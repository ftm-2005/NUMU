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


class ForgotRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class ResetRequest(BaseModel):
    access_token: str = Field(min_length=1, max_length=4096)
    refresh_token: str = Field(default="", max_length=2048)
    password: str = Field(min_length=8, max_length=128)


# Where the reset email's link may send people back to. Anything else falls
# back to the live site, so the email can't be pointed at another website.
APP_ORIGINS = (
    "https://numu-five.vercel.app",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)


def reset_redirect(origin):
    origin = (origin or "").rstrip("/")
    base = origin if origin in APP_ORIGINS else APP_ORIGINS[0]
    return f"{base}/?reset=1"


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


def join_board(session):
    """Give a new or returning player a leaderboard row straight away, at 0 points,
    so teammates see them before they finish a lesson. Never blocks logging in."""
    user = (session or {}).get("user") or {}
    if not user.get("id"):
        return session
    name = (user.get("name") or (user.get("email") or "Investor").split("@")[0])[:40]
    try:
        from datetime import datetime, timezone
        supabase_api.get_client().table("player_stats").upsert(
            {"user_id": user["id"], "name": name, "last_seen": datetime.now(timezone.utc).isoformat()},
            on_conflict="user_id",
        ).execute()
    except Exception:
        pass
    return session


@router.post("/signup")
def signup(request: SignupRequest):
    require_configured()

    try:
        return join_board(supabase_api.sign_up(
            request.name.strip(),
            request.email.strip().lower(),
            request.password,
        ))
    except AuthError as exc:
        raise auth_failure(exc)


@router.post("/login")
def login(request: LoginRequest):
    require_configured()

    try:
        return join_board(supabase_api.sign_in(
            request.email.strip().lower(),
            request.password,
        ))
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


@router.post("/forgot")
def forgot(request: ForgotRequest, origin: str | None = Header(default=None)):
    """Email a reset link. Always answers the same way, so nobody can use it
    to find out which emails have accounts."""
    require_configured()
    email = request.email.strip().lower()

    try:
        supabase_api.send_password_reset(email, reset_redirect(origin))
    except AuthError as exc:
        if exc.status_code == 429 or "rate limit" in exc.message.lower():
            raise HTTPException(
                status_code=429,
                detail="Too many reset emails. Wait a few minutes, then try again.",
            )
        if exc.status_code >= 500:
            raise auth_failure(exc)

    return {"ok": True}


@router.post("/reset")
def reset(request: ResetRequest):
    """Set a new password using the session from the reset link."""
    require_configured()

    try:
        user = supabase_api.set_password(request.access_token, request.password)
    except AuthError as exc:
        if exc.status_code >= 500:
            raise auth_failure(exc)
        if "different from the old" in exc.message.lower() or "same" in exc.message.lower():
            raise HTTPException(status_code=400, detail="Choose a password you haven't used before.")
        if "weak" in exc.message.lower() or "password" in exc.message.lower() and "should" in exc.message.lower():
            raise HTTPException(status_code=400, detail=exc.message)
        raise HTTPException(
            status_code=401,
            detail="This reset link has expired. Ask for a new one.",
        )

    return {
        "access_token": request.access_token,
        "refresh_token": request.refresh_token,
        "user": user,
    }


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
