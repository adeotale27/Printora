"""Customer authentication. Provider is chosen by CUSTOMER_AUTH_PROVIDER:
- "clerk"  (default): Emergent-managed Google sign-in via Clerk; Bearer session JWT verified server-side.
- "google": your own Google OAuth client (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI);
            server-side code exchange, opaque session token in an HTTP-only cookie.
Customer identity never grants admin access: admin routes only accept admin sessions."""
import hashlib
import logging
import os
import secrets
from datetime import timedelta
from urllib.parse import urlencode

import httpx
import jwt
import requests
from fastapi import HTTPException, Request
from starlette.concurrency import run_in_threadpool

from clerk_auth import CLERK_BACKEND_API, _secret_key, require_user
from core.db import db
from core.observability import metrics
from core.util import new_id, now
from services.pricing import to_dt

log = logging.getLogger("printora.customer_auth")
PROVIDER = os.environ.get("CUSTOMER_AUTH_PROVIDER", "clerk")
COOKIE = "printora_session"
SECURE = os.environ.get("COOKIE_SECURE", "true").lower() == "true"
SESSION_DAYS = int(os.environ.get("CUSTOMER_SESSION_DAYS", "7"))
TEST_TOKEN = os.environ.get("CUSTOMER_TEST_TOKEN", "")
TEST_ALLOWED = os.environ.get("APP_ENV", "production") in ("development", "test") and len(TEST_TOKEN) >= 24
GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
_google_jwks = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", lifespan=3600, timeout=10)


def _hash(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


def public_user(u: dict) -> dict:
    return {k: u.get(k) for k in ("id", "email", "name", "avatar", "preferred_currency", "created_at", "status")}


async def _upsert(provider: str, uid: str, profile: dict | None) -> dict:
    existing = await db.users.find_one({"provider": provider, "provider_user_id": uid})
    if existing and existing.get("email") and not profile:
        if (now() - to_dt(existing.get("last_seen", now()))).total_seconds() > 300:
            await db.users.update_one({"id": existing["id"]}, {"$set": {"last_seen": now()}})
        return existing
    profile = profile or {}
    fields = {"email": profile.get("email", ""), "name": profile.get("name", ""), "avatar": profile.get("avatar", ""), "last_seen": now()}
    await db.users.update_one({"provider": provider, "provider_user_id": uid},
                              {"$set": fields, "$setOnInsert": {"id": new_id(), "status": "active", "created_at": now(),
                                                                "preferred_currency": None}}, upsert=True)
    return await db.users.find_one({"provider": provider, "provider_user_id": uid})


def _clerk_profile(uid: str) -> dict:
    r = requests.get(f"{CLERK_BACKEND_API}/users/{uid}", timeout=10,
                     headers={"Authorization": f"Bearer {_secret_key()}", "User-Agent": "printora"})
    r.raise_for_status()
    u = r.json()
    primary = next((e["email_address"] for e in u.get("email_addresses", []) if e["id"] == u.get("primary_email_address_id")), "")
    name = " ".join(x for x in [u.get("first_name"), u.get("last_name")] if x)
    return {"email": primary, "name": name, "avatar": u.get("image_url", "")}


async def require_customer(request: Request) -> dict:
    if TEST_ALLOWED and request.headers.get("x-test-customer") and secrets.compare_digest(request.headers["x-test-customer"], TEST_TOKEN):
        tag = request.headers.get("x-test-customer-id", "qa")[:40]
        user = await _upsert("test", tag, {"email": f"{tag}@test.printora.local", "name": f"QA {tag}"})
    elif PROVIDER == "google":
        token = request.cookies.get(COOKIE)
        sess = token and await db.customer_sessions.find_one({"token_hash": _hash(token), "revoked": False})
        if not sess or to_dt(sess["expires_at"]) <= now():
            metrics.events["auth_failure"] += 1
            raise HTTPException(401, "Please sign in with Google")
        user = await db.users.find_one({"id": sess["user_id"]})
    else:
        try:
            claims = require_user(request)
        except HTTPException:
            metrics.events["auth_failure"] += 1
            raise
        user = await db.users.find_one({"provider": "clerk", "provider_user_id": claims["user_id"]})
        if not user or not user.get("email"):
            try:
                profile = await run_in_threadpool(_clerk_profile, claims["user_id"])
            except Exception as exc:
                log.error("could not load Clerk profile: %s", exc)
                profile = {"email": "", "name": "", "avatar": ""}
            user = await _upsert("clerk", claims["user_id"], profile)
        else:
            user = await _upsert("clerk", claims["user_id"], None)
    if not user:
        raise HTTPException(401, "Please sign in")
    if user.get("status") == "blocked":
        raise HTTPException(403, "This account has been disabled")
    return user


# ---- Own Google OAuth (used when CUSTOMER_AUTH_PROVIDER=google) ----
def google_start_url(state: str) -> str:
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
