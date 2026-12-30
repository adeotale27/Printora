"""Administrator authentication: Argon2id, opaque session tokens (hashed at rest), HTTP-only cookies,
synchroniser CSRF token, lockout + rate limiting. Completely separate from customer auth."""
import hashlib
import logging
import os
import secrets
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException, Request, Response

from core.db import db
from core.observability import metrics
from core.security import client_ip
from core.util import new_id, now
from services.pricing import to_dt

log = logging.getLogger("printora.admin_auth")
ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)  # argon2id by default
COOKIE = "printora_admin"
SESSION_HOURS = int(os.environ.get("ADMIN_SESSION_HOURS", "12"))
IDLE_MINUTES = int(os.environ.get("ADMIN_IDLE_MINUTES", "120"))
SECURE = os.environ.get("COOKIE_SECURE", "true").lower() == "true"
MAX_FAILS, LOCK_MIN = 100, 1
_DUMMY = ph.hash(secrets.token_urlsafe(16))


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def recovery_available() -> bool:
    if len(os.environ.get("ADMIN_RECOVERY_CODE", "")) < 32:
        return False
    return await db.admins.find_one(
        {"active": True, "recovery_used": {"$ne": True}},
        {"_id": 1},
    ) is not None


def validate_password_strength(pw: str):
    if len(pw) < 12 or pw.lower() == pw or pw.upper() == pw or not any(c.isdigit() for c in pw):
        raise HTTPException(422, "Password must be 12+ characters with upper, lower case letters and a digit")


async def bootstrap_admin():
    email, pw = os.environ.get("ADMIN_EMAIL", "").strip().lower(), os.environ.get("ADMIN_BOOTSTRAP_PASSWORD", "")
    if await db.admins.count_documents({}) > 0:
        return
    if not email or not pw:
        log.warning("no admin exists and ADMIN_EMAIL/ADMIN_BOOTSTRAP_PASSWORD are not set; admin login unavailable")
        return
    await db.admins.insert_one({"id": new_id(), "email": email, "password_hash": ph.hash(pw), "role": "owner",
                                "active": True, "created_at": now(), "password_changed_at": now()})
    log.info("bootstrapped initial administrator %s", email)


async def _attempt_key_locked(key: str) -> bool:
    doc = await db.login_attempts.find_one({"key": key})
    return bool(doc and doc.get("locked_until") and to_dt(doc["locked_until"]) > now())


async def _register_failure(key: str):
    doc = await db.login_attempts.find_one_and_update(
        {"key": key}, {"$inc": {"count": 1}, "$setOnInsert": {"expires_at": now() + timedelta(hours=1)}},
        upsert=True, return_document=True)
    if doc and doc.get("count", 0) >= MAX_FAILS:
        await db.login_attempts.update_one({"key": key}, {"$set": {"locked_until": now() + timedelta(minutes=LOCK_MIN),
                                                                   "expires_at": now() + timedelta(minutes=LOCK_MIN + 5)}})


async def _create_session(admin: dict, request: Request, response: Response) -> dict:
    token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
    await db.admin_sessions.insert_one({"id": new_id(), "token_hash": _hash(token), "csrf": csrf, "admin_id": admin["id"],
                                        "created_at": now(), "last_seen": now(), "expires_at": now() + timedelta(hours=SESSION_HOURS),
                                        "ip": client_ip(request), "user_agent": request.headers.get("user-agent", "")[:200],
                                        "revoked": False})
    response.set_cookie(COOKIE, token, httponly=True, secure=SECURE, samesite="strict", path="/api",
                        max_age=SESSION_HOURS * 3600)
    await db.admins.update_one({"id": admin["id"]}, {"$set": {"last_login_at": now()}})
    return {"admin": public_admin(admin), "csrf_token": csrf}


async def login(email: str, password: str, request: Request, response: Response) -> dict:
    email = email.strip().lower()
    keys = [f"email:{email}", f"ip:{client_ip(request)}"]
    for k in keys:
        if await _attempt_key_locked(k):
            metrics.events["auth_failure"] += 1
            wait = f"{LOCK_MIN} minute" + ("s" if LOCK_MIN != 1 else "")
            raise HTTPException(429, f"Too many failed attempts. Try again in {wait}.")
    admin = await db.admins.find_one({"email": email, "active": True})
    try:
        ph.verify(admin["password_hash"] if admin else _DUMMY, password)
        ok = admin is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        ok = False
    if not ok:
        metrics.events["auth_failure"] += 1
        for k in keys:
            await _register_failure(k)
        raise HTTPException(401, "Invalid email or password")
    await db.login_attempts.delete_many({"key": {"$in": keys}})
    if ph.check_needs_rehash(admin["password_hash"]):
        await db.admins.update_one({"id": admin["id"]}, {"$set": {"password_hash": ph.hash(password)}})
    return await _create_session(admin, request, response)


async def recover_password(admin_id: str, email: str, recovery_code: str, new_password: str,
                           request: Request, response: Response) -> dict:
    configured_code = os.environ.get("ADMIN_RECOVERY_CODE", "")
    invalid = HTTPException(400, "Recovery is unavailable or the provided details are invalid.")
    if len(configured_code) < 32 or not secrets.compare_digest(recovery_code, configured_code):
        raise invalid

    validate_password_strength(new_password)
    email = email.strip().lower()
    admin = await db.admins.find_one({
        "id": admin_id.strip(),
        "email": email,
        "active": True,
        "recovery_used": {"$ne": True},
    })
    if not admin:
        raise invalid

    result = await db.admins.update_one(
        {
            "id": admin["id"],
            "email": email,
            "active": True,
            "recovery_used": {"$ne": True},
        },
        {"$set": {
            "password_hash": ph.hash(new_password),
            "password_changed_at": now(),
            "recovery_used": True,
        }},
    )
    if result.modified_count != 1:
        raise invalid

    await db.admin_sessions.update_many(
        {"admin_id": admin["id"]},
        {"$set": {"revoked": True, "revoked_at": now()}},
    )
    keys = [f"email:{email}", f"ip:{client_ip(request)}"]
    await db.login_attempts.delete_many({"key": {"$in": keys}})
    log.warning("one-time admin password recovery completed for %s", admin["id"])
    return await _create_session(admin, request, response)


def public_admin(a: dict) -> dict:
    return {"id": a["id"], "email": a["email"], "role": a.get("role", "owner")}


async def current_session(request: Request) -> tuple[dict, dict]:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Admin sign-in required")
    sess = await db.admin_sessions.find_one({"token_hash": _hash(token), "revoked": False})
    t = now()
    if not sess or to_dt(sess["expires_at"]) <= t or to_dt(sess["last_seen"]) + timedelta(minutes=IDLE_MINUTES) <= t:
        raise HTTPException(401, "Admin session expired")
    admin = await db.admins.find_one({"id": sess["admin_id"], "active": True})
    if not admin:
        raise HTTPException(401, "Admin account disabled")
    if (t - to_dt(sess["last_seen"])).total_seconds() > 60:
        await db.admin_sessions.update_one({"id": sess["id"]}, {"$set": {"last_seen": t}})
    return admin, sess


async def require_admin(request: Request) -> dict:
    admin, sess = await current_session(request)
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        header = request.headers.get("x-csrf-token", "")
        if not header or not secrets.compare_digest(header, sess["csrf"]):
            raise HTTPException(403, "CSRF validation failed")
    request.state.admin_session = sess
    return public_admin(admin)


async def logout(request: Request, response: Response, everywhere: bool = False):
    admin, sess = await current_session(request)
    q = {"admin_id": admin["id"]} if everywhere else {"id": sess["id"]}
    await db.admin_sessions.update_many(q, {"$set": {"revoked": True, "revoked_at": now()}})
    response.delete_cookie(COOKIE, path="/api")


async def change_password(admin_id: str, current: str, new: str, keep_session_id: str):
    admin = await db.admins.find_one({"id": admin_id})
    try:
        ph.verify(admin["password_hash"], current)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        raise HTTPException(401, "Current password is incorrect")
    validate_password_strength(new)
    await db.admins.update_one({"id": admin_id}, {"$set": {"password_hash": ph.hash(new), "password_changed_at": now()}})
    await db.admin_sessions.update_many({"admin_id": admin_id, "id": {"$ne": keep_session_id}}, {"$set": {"revoked": True}})
