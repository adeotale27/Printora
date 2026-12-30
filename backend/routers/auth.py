import os
import secrets

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, Field

from core.security import rate_limit
from services import admin_auth, customer_auth

router = APIRouter(prefix="/api")


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class PasswordIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(min_length=12, max_length=200)


class AdminRecoveryIn(BaseModel):
    admin_id: str = Field(min_length=1, max_length=100)
    email: EmailStr
    recovery_code: str = Field(min_length=32, max_length=256)
    new_password: str = Field(min_length=12, max_length=200)


class CustomerEmailRegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)


class CustomerEmailLoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


@router.post("/admin/auth/login", dependencies=[Depends(rate_limit("admin-login", 30, 900))])
async def admin_login(body: LoginIn, request: Request, response: Response):
    return await admin_auth.login(body.email, body.password, request, response)


@router.get("/admin/auth/recovery-status")
async def admin_recovery_status():
    return {"enabled": await admin_auth.recovery_available()}


@router.post("/admin/auth/recover", dependencies=[Depends(rate_limit("admin-recovery", 5, 900))])
async def admin_recover(body: AdminRecoveryIn, request: Request, response: Response):
    return await admin_auth.recover_password(
        body.admin_id, body.email, body.recovery_code, body.new_password, request, response
    )


@router.get("/admin/auth/me")
async def admin_me(request: Request):
    admin, sess = await admin_auth.current_session(request)
    return {"admin": admin_auth.public_admin(admin), "csrf_token": sess["csrf"], "expires_at": sess["expires_at"].isoformat()}


@router.post("/admin/auth/logout")
async def admin_logout(request: Request, response: Response, _=Depends(admin_auth.require_admin)):
    await admin_auth.logout(request, response)
    return {"ok": True}


@router.post("/admin/auth/logout-all")
async def admin_logout_all(request: Request, response: Response, _=Depends(admin_auth.require_admin)):
    await admin_auth.logout(request, response, everywhere=True)
    return {"ok": True}


@router.post("/admin/auth/password")
async def admin_password(body: PasswordIn, request: Request, admin=Depends(admin_auth.require_admin)):
    await admin_auth.change_password(admin["id"], body.current_password, body.new_password, request.state.admin_session["id"])
    from services.audit import log_action
    await log_action(admin, "password_changed", "admin", admin["id"])
    return {"ok": True}


# ---- customer auth ----
@router.get("/auth/config")
async def auth_config():
    return {"google_enabled": customer_auth.google_enabled(), "email_enabled": True}


@router.get("/auth/me")
async def customer_me(user=Depends(customer_auth.require_customer)):
    return customer_auth.public_user(user)


@router.post("/auth/email/register", dependencies=[Depends(rate_limit("customer-email-register", 5, 3600))])
async def customer_email_register(body: CustomerEmailRegisterIn, request: Request, response: Response):
    user = await customer_auth.register_email(body.name, body.email, body.password, request, response)
    return {"user": user}


@router.post("/auth/email/login", dependencies=[Depends(rate_limit("customer-email-login", 10, 900))])
async def customer_email_login(body: CustomerEmailLoginIn, request: Request, response: Response):
    user = await customer_auth.login_email(body.email, body.password, request, response)
    return {"user": user}


@router.get("/auth/google/start")
async def google_start():
    if not customer_auth.google_enabled():
        raise HTTPException(503, "Google sign-in is not configured")
    state = secrets.token_urlsafe(24)
    resp = RedirectResponse(customer_auth.google_start_url(state), status_code=302)
    resp.set_cookie("printora_oauth_state", state, httponly=True, secure=customer_auth.SECURE, samesite="lax", max_age=600, path="/api/auth")
    return resp


@router.get("/auth/google/callback")
async def google_callback(request: Request, code: str = "", state: str = ""):
    if not customer_auth.google_enabled():
        raise HTTPException(503, "Google sign-in is not configured")
    expected = request.cookies.get("printora_oauth_state", "")
    if not code or not state or not expected or not secrets.compare_digest(state, expected):
        raise HTTPException(400, "Invalid OAuth state")
    token = await customer_auth.google_finish(code)
    resp = RedirectResponse(os.environ.get("FRONTEND_URL", "") + "/shop", status_code=302)
    resp.set_cookie(customer_auth.COOKIE, token, httponly=True, secure=customer_auth.SECURE, samesite="lax",
                    max_age=customer_auth.SESSION_DAYS * 86400, path="/api")
    resp.delete_cookie("printora_oauth_state", path="/api/auth")
    return resp


@router.post("/auth/logout")
async def customer_logout(request: Request, response: Response, _: dict = Body(default={})):
    token = request.cookies.get(customer_auth.COOKIE)
    if token:
        from core.db import db
        await db.customer_sessions.update_many({"token_hash": customer_auth._hash(token)}, {"$set": {"revoked": True}})
    response.delete_cookie(customer_auth.COOKIE, path="/api")
    return {"ok": True}
