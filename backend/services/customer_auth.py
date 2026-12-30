"""Customer authentication: own Google OAuth and Mongo-backed email/password sessions."""
import hashlib
import os
import re
import secrets
from datetime import timedelta
from urllib.parse import urlencode

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
import httpx
import jwt
from fastapi import HTTPException, Request, Response
from pymongo.errors import DuplicateKeyError

from core.db import db
from core.observability import metrics
from core.security import client_ip
from core.util import new_id, now
from services.pricing import to_dt

COOKIE = "printora_session"
SECURE = os.environ.get("COOKIE_SECURE", "true").lower() == "true"
SESSION_DAYS = int(os.environ.get("CUSTOMER_SESSION_DAYS", "7"))
TEST_TOKEN = os.environ.get("CUSTOMER_TEST_TOKEN", "")
TEST_ALLOWED = os.environ.get("APP_ENV", "production") in ("development", "test") and len(TEST_TOKEN) >= 24
GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
_google_jwks = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", lifespan=3600, timeout=10)
_password_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
_dummy_password_hash = _password_hasher.hash(secrets.token_urlsafe(16))


def _hash(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


def google_enabled() -> bool:
    return all(os.environ.get(key) for key in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"))


def public_user(u: dict) -> dict:
    return {k: u.get(k) for k in ("id", "email", "name", "avatar", "preferred_currency", "created_at", "status")}


def validate_email_password(password: str) -> None:
    if len(password) < 12 or password.lower() == password or password.upper() == password or not any(c.isdigit() for c in password):
        raise HTTPException(422, "Password must be 12+ characters with upper, lower case letters and a digit")


async def _create_customer_session(user: dict, request: Request, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    created = now()
    await db.customer_sessions.insert_one({
        "id": new_id(),
        "token_hash": _hash(token),
        "user_id": user["id"],
        "created_at": created,
        "expires_at": created + timedelta(days=SESSION_DAYS),
        "ip": client_ip(request),
        "user_agent": request.headers.get("user-agent", "")[:200],
        "revoked": False,
    })
    response.set_cookie(COOKIE, token, httponly=True, secure=SECURE, samesite="lax", path="/api",
                        max_age=SESSION_DAYS * 86400)


async def register_email(name: str, email: str, password: str, request: Request, response: Response) -> dict:
    email_key = email.strip().lower()
    customer_name = name.strip()[:120]
    if not customer_name:
        raise HTTPException(422, "Name is required")
    validate_email_password(password)
    existing = await db.users.find_one({
        "$or": [
            {"email_key": email_key},
            {"email": {"$regex": f"^{re.escape(email_key)}$", "$options": "i"}},
        ]
    })
    if existing:
        raise HTTPException(409, "An account with this email already exists. Sign in with its original method.")
    created = now()
    user = {
        "id": new_id(),
        "provider": "email",
        "provider_user_id": email_key,
        "email": email_key,
        "email_key": email_key,
        "password_hash": _password_hasher.hash(password),
        "name": customer_name,
        "avatar": "",
        "status": "active",
        "preferred_currency": None,
        "created_at": created,
        "password_changed_at": created,
    }
    try:
        await db.users.insert_one(dict(user))
    except DuplicateKeyError:
        raise HTTPException(409, "An account with this email already exists. Sign in with its original method")
    await _create_customer_session(user, request, response)
    return public_user(user)


async def login_email(email: str, password: str, request: Request, response: Response) -> dict:
    email_key = email.strip().lower()
    user = await db.users.find_one({"email_key": email_key})
    stored_hash = user.get("password_hash") if user else None
    try:
        password_ok = _password_hasher.verify(stored_hash or _dummy_password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError, TypeError):
        password_ok = False
    if not user or not stored_hash or not password_ok:
        metrics.events["auth_failure"] += 1
        raise HTTPException(401, "Invalid email or password")
    if user.get("status") == "blocked":
        raise HTTPException(403, "This account has been disabled")
    if _password_hasher.check_needs_rehash(user["password_hash"]):
        await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": _password_hasher.hash(password)}})
    await _create_customer_session(user, request, response)
    return public_user(user)


async def _upsert(provider: str, uid: str, profile: dict | None) -> dict:
    existing = await db.users.find_one({"provider": provider, "provider_user_id": uid})
    if existing and existing.get("email") and not profile:
        if (now() - to_dt(existing.get("last_seen", now()))).total_seconds() > 300:
            await db.users.update_one({"id": existing["id"]}, {"$set": {"last_seen": now()}})
        return existing
    profile = profile or {}
    fields = {"email": profile.get("email", ""), "name": profile.get("name", ""), "avatar": profile.get("avatar", ""), "last_seen": now()}
    if provider == "google" and fields["email"]:
        email = fields["email"].strip().lower()
        previous = await db.users.find_one({
            "$or": [
                {"email_key": email},
                {"email": {"$regex": f"^{re.escape(email)}$", "$options": "i"}},
            ]
        })
        if previous and previous.get("provider") != "google":
            fields["email"] = email
            try:
                await db.users.update_one({"id": previous["id"], "provider": previous["provider"]},
                                          {"$set": {"provider": "google", "provider_user_id": uid, **fields}})
            except DuplicateKeyError:
                raise HTTPException(409, "Could not link this Google account to the existing customer record")
            return await db.users.find_one({"id": previous["id"]})
    await db.users.update_one({"provider": provider, "provider_user_id": uid},
                              {"$set": fields, "$setOnInsert": {"id": new_id(), "status": "active", "created_at": now(),
                                                                "preferred_currency": None}}, upsert=True)
    return await db.users.find_one({"provider": provider, "provider_user_id": uid})


async def optional_customer(request: Request) -> dict | None:
    if TEST_ALLOWED and request.headers.get("x-test-customer") and secrets.compare_digest(request.headers["x-test-customer"], TEST_TOKEN):
        tag = request.headers.get("x-test-customer-id", "qa")[:40]
        user = await _upsert("test", tag, {"email": f"{tag}@test.printora.local", "name": f"QA {tag}"})
    else:
        token = request.cookies.get(COOKIE)
        sess = token and await db.customer_sessions.find_one({"token_hash": _hash(token), "revoked": False})
        user = await db.users.find_one({"id": sess["user_id"]}) if sess and to_dt(sess["expires_at"]) > now() else None
    return user


async def require_customer(request: Request) -> dict:
    user = await optional_customer(request)
    if not user:
        metrics.events["auth_failure"] += 1
        raise HTTPException(401, "Please sign in")
    if user.get("status") == "blocked":
        raise HTTPException(403, "This account has been disabled")
    return user


# ---- First-party Google OAuth ----
def google_start_url(state: str) -> str:
    if not google_enabled():
        raise HTTPException(503, "Google sign-in is not configured")
    return GOOGLE_AUTH + "?" + urlencode({"client_id": os.environ["GOOGLE_CLIENT_ID"], "redirect_uri": os.environ["GOOGLE_REDIRECT_URI"],
                                          "response_type": "code", "scope": "openid email profile", "state": state,
                                          "prompt": "select_account"})


async def google_finish(code: str) -> str:
    async with httpx.AsyncClient(timeout=10) as http:
        r = await http.post(GOOGLE_TOKEN, data={"code": code, "client_id": os.environ["GOOGLE_CLIENT_ID"],
                                                "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
                                                "redirect_uri": os.environ["GOOGLE_REDIRECT_URI"], "grant_type": "authorization_code"})
    if r.status_code != 200:
        raise HTTPException(401, "Google sign-in failed")
    id_token = r.json().get("id_token", "")
    key = _google_jwks.get_signing_key_from_jwt(id_token).key
    claims = jwt.decode(id_token, key=key, algorithms=["RS256"], audience=os.environ["GOOGLE_CLIENT_ID"],
                        issuer=["https://accounts.google.com", "accounts.google.com"])
    if not claims.get("email_verified"):
        raise HTTPException(401, "Google email is not verified")
    user = await _upsert("google", claims["sub"], {"email": claims.get("email", ""), "name": claims.get("name", ""),
                                                   "avatar": claims.get("picture", "")})
    token = secrets.token_urlsafe(32)
    await db.customer_sessions.insert_one({"token_hash": _hash(token), "user_id": user["id"], "created_at": now(),
                                           "expires_at": now() + timedelta(days=SESSION_DAYS), "revoked": False})
    return token
