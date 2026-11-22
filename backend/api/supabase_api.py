"""
Supabase: real accounts and saved portfolios.

Accounts use Supabase Auth over plain HTTP. Portfolios use the tables and the
apply_trade function defined in backend/supabase_schema.sql.

SUPABASE_KEY must be the project's secret (service role) key. The tables have
Row Level Security on with no policies, so only this server can use them.
The key stays on the server and is never sent to the browser.

When SUPABASE_URL / SUPABASE_KEY are not set, is_configured() is False and the
app keeps its demo behaviour (demo login, one shared in-memory portfolio).
"""

from datetime import datetime, timezone
from decimal import Decimal
from functools import lru_cache

import httpx

from config import SUPABASE_KEY, SUPABASE_URL
from simulation.simulation import STARTING_BALANCE


# Postgres error code for "raise exception" inside apply_trade
# (insufficient funds, not enough shares, bad quantity...).
_TRADE_REJECTED = "P0001"

_TIMEOUT = 15


class AuthError(Exception):
    """A Supabase Auth request was refused (wrong password, expired token...)."""

    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def is_configured():
    return bool(SUPABASE_URL and SUPABASE_KEY)


def utc_now():
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Accounts (Supabase Auth)
# ---------------------------------------------------------------------------

def _auth_request(method, path, *, token=None, json=None, params=None):
    headers = {"apikey": SUPABASE_KEY}

    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        response = httpx.request(
            method,
            f"{SUPABASE_URL.rstrip('/')}/auth/v1{path}",
            headers=headers,
            json=json,
            params=params,
            timeout=_TIMEOUT,
        )
    except httpx.HTTPError as exc:
        raise AuthError(
            "Could not reach the account service. Try again.", 503
        ) from exc

    try:
        body = response.json() if response.content else {}
    except ValueError:
        body = {}

    if response.status_code >= 400:
        message = (
            body.get("msg")
            or body.get("error_description")
            or body.get("message")
            or "Account request failed"
        )
        status = response.status_code if response.status_code < 500 else 502
        raise AuthError(str(message), status)

    return body


def _public_user(user):
    metadata = user.get("user_metadata") or {}
    return {
        "id": user["id"],
        "email": user.get("email"),
        "name": metadata.get("name") or "",
    }


def _session(body):
    return {
        "access_token": body["access_token"],
        "refresh_token": body["refresh_token"],
        "expires_in": body.get("expires_in"),
        "user": _public_user(body["user"]),
    }


def sign_up(name, email, password):
    """
    Create an account. Returns a session, or {"needs_confirmation": True}
    when the Supabase project requires the email to be confirmed first.
    """
    body = _auth_request(
        "POST",
        "/signup",
        json={
            "email": email,
            "password": password,
            "data": {"name": name},
        },
    )

    if body.get("access_token"):
        return _session(body)

    return {"needs_confirmation": True}


def sign_in(email, password):
    body = _auth_request(
        "POST",
        "/token",
        params={"grant_type": "password"},
        json={"email": email, "password": password},
    )
    return _session(body)


def refresh_session(refresh_token):
    body = _auth_request(
        "POST",
        "/token",
        params={"grant_type": "refresh_token"},
        json={"refresh_token": refresh_token},
    )
    return _session(body)


def get_user(access_token):
    """Check an access token with Supabase and return its user."""
    return _public_user(_auth_request("GET", "/user", token=access_token))


def sign_out(access_token):
    _auth_request("POST", "/logout", token=access_token)


def send_password_reset(email, redirect_to):
    """Ask Supabase to email a password-reset link. The link comes back to
    redirect_to with a short-lived session in the URL."""
    _auth_request(
        "POST",
        "/recover",
        params={"redirect_to": redirect_to},
        json={"email": email},
    )


def set_password(access_token, password):
    """Change the password of the account that owns access_token."""
    return _public_user(
        _auth_request("PUT", "/user", token=access_token, json={"password": password})
    )


# ---------------------------------------------------------------------------
# Portfolios (database)
# ---------------------------------------------------------------------------

@lru_cache(maxsize=1)
def get_client():
    """Create the Supabase database client once, on first use."""
    if not is_configured():
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_KEY must be set in backend/.env"
        )

    from supabase import create_client
    from supabase.lib.client_options import SyncClientOptions

    # Supabase closes idle connections. The library's default shared HTTP/2
    # connection then fails with "Server disconnected" on the next requests.
    # Use HTTP/1.1, drop idle connections early, and retry a dropped one once.
    http = httpx.Client(
        http2=False,
        timeout=_TIMEOUT,
        limits=httpx.Limits(max_keepalive_connections=10, keepalive_expiry=20),
        transport=_RetryDroppedTransport(),
    )
    return create_client(SUPABASE_URL, SUPABASE_KEY, options=SyncClientOptions(httpx_client=http))


class _RetryDroppedTransport(httpx.HTTPTransport):
    """Retry once when a pooled connection turns out to be closed."""

    def __init__(self):
        super().__init__(http2=False, limits=httpx.Limits(max_keepalive_connections=10, keepalive_expiry=20))

    def handle_request(self, request):
        try:
            return super().handle_request(request)
        except (httpx.RemoteProtocolError, httpx.ReadError, httpx.ConnectError):
            return super().handle_request(request)


def _transaction_from_row(row):
    """Convert a transactions row to the shape simulation.py produces."""
    return {
        "type": row["type"],
        "symbol": row["symbol"],
        "quantity": row["quantity"],
        "price": str(Decimal(str(row["price"]))),
        "total": str(Decimal(str(row["total"]))),
        "timestamp": row["created_at"],
        "data_mode": row["data_mode"],
    }


def load_portfolio(user_id):
    """
    Read a user's portfolio in the same shape as
    simulation.create_portfolio(), so get_portfolio_value() and
    get_transaction_history() work on it unchanged.

    A user with no trades yet gets a fresh starting portfolio.
    """
    client = get_client()

    portfolio_rows = (
        client.table("portfolios")
        .select("cash")
        .eq("user_id", user_id)
        .execute()
        .data
    )

    if not portfolio_rows:
        return {
            "cash": STARTING_BALANCE,
            "holdings": {},
            "transactions": [],
        }

    holding_rows = (
        client.table("holdings")
        .select("symbol, quantity")
        .eq("user_id", user_id)
        .execute()
        .data
    )

    transaction_rows = (
        client.table("transactions")
        .select("*")
        .eq("user_id", user_id)
        .order("created_at")
        .order("id")
        .execute()
        .data
    )

    return {
        "cash": Decimal(str(portfolio_rows[0]["cash"])),
        "holdings": {
            row["symbol"]: row["quantity"] for row in holding_rows
        },
        "transactions": [
            _transaction_from_row(row) for row in transaction_rows
        ],
    }


def apply_trade(user_id, trade_type, symbol, quantity, price, data_mode="manual_snapshot"):
    """
    Record one buy or sell. The database checks funds/shares and updates
    cash, holdings and history together.

    Returns the transaction. Raises ValueError when the trade is rejected,
    matching what simulation.buy_stock / sell_stock raise.
    """
    from postgrest.exceptions import APIError

    try:
        response = (
            get_client()
            .rpc(
                "apply_trade",
                {
                    "p_user_id": user_id,
                    "p_type": trade_type,
                    "p_symbol": symbol,
                    "p_quantity": quantity,
                    "p_price": str(price),
                    "p_data_mode": data_mode,
                },
            )
            .execute()
        )
    except APIError as exc:
        if exc.code == _TRADE_REJECTED:
            raise ValueError(exc.message) from exc
        raise

    row = response.data
    if isinstance(row, list):
        row = row[0]

    return _transaction_from_row(row)
