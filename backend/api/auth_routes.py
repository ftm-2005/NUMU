"""Routes for real accounts (Supabase Auth).

The browser only ever talks to these routes. The Supabase key stays here.
"""

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from api import supabase_api
from api.supabase_api import AuthError


router = APIRouter(prefix="/api/auth", tags=["Accounts"])


class SignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=2048)


def require_configured():
    if not supabase_api.is_configured():
        raise HTTPException(
            status_code=503,
            detail="Accounts are not set up on this server yet",
        )


def bearer_token(authorization):
    scheme, _, token = (authorization or "").partition(" ")

    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(status_code=401, detail="Log in to continue")

    return token.strip()


def current_user(authorization: str | None = Header(default=None)):
    """FastAPI dependency: the logged-in user, or a 401."""
    require_configured()
    token = bearer_token(authorization)

    try:
        return supabase_api.get_user(token)
    except AuthError as exc:
        if exc.status_code >= 500:
            raise HTTPException(status_code=exc.status_code, detail=exc.message)
        raise HTTPException(
            status_code=401,
            detail="Your session has expired. Log in again.",
        )


def auth_failure(exc):
    return HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("/status")
def status():
    """Lets the app choose between real accounts and the demo login."""
    return {"enabled": supabase_api.is_configured()}


@router.post("/signup")
def signup(request: SignupRequest):
    require_configured()

    try:
        return supabase_api.sign_up(
            request.name.strip(),
            request.email.strip().lower(),
            request.password,
        )
    except AuthError as exc:
        raise auth_failure(exc)


@router.post("/login")
def login(request: LoginRequest):
    require_configured()

    try:
        return supabase_api.sign_in(
            request.email.strip().lower(),
            request.password,
        )
    except AuthError as exc:
        if "invalid login credentials" in exc.message.lower():
            raise HTTPException(
                status_code=400,
                detail="Wrong email or password.",
            )
        raise auth_failure(exc)


@router.post("/refresh")
def refresh(request: RefreshRequest):
    require_configured()

    try:
        return supabase_api.refresh_session(request.refresh_token)
    except AuthError as exc:
        if exc.status_code >= 500:
            raise auth_failure(exc)
        raise HTTPException(
            status_code=401,
            detail="Your session has expired. Log in again.",
        )


@router.get("/me")
def me(authorization: str | None = Header(default=None)):
    return {"user": current_user(authorization)}


@router.post("/logout")
def logout(authorization: str | None = Header(default=None)):
    require_configured()
    token = bearer_token(authorization)

    try:
        supabase_api.sign_out(token)
    except AuthError:
        # The token is already invalid or expired: nothing left to end.
        pass

    return {"ok": True}
