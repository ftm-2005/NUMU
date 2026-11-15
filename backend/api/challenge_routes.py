"""Routes for the daily challenge with real closing prices (needs accounts)."""

from typing import Literal

from fastapi import APIRouter, Header, HTTPException
from postgrest.exceptions import APIError
from pydantic import BaseModel, Field

from api import supabase_api
from api.auth_routes import current_user
from api.challenge import REASONS, market_changes, score_pending
from api.market_calendar import lock_time, next_session_date
from api.qse_api import get_all_stocks
from api.sectors import sector_for


router = APIRouter(prefix="/api/challenge", tags=["Daily challenge"])

HISTORY_LIMIT = 20

# PostgREST code for a table that does not exist yet.
_MISSING_TABLE = "PGRST205"


def _not_set_up(exc):
    if getattr(exc, "code", None) == _MISSING_TABLE:
        return HTTPException(
            status_code=503,
            detail="The daily challenge isn't set up on the server yet.",
        )
    return exc

_NUMBERS = ("return_pct", "percentile")


class EntryRequest(BaseModel):
    picks: list[str] = Field(min_length=3, max_length=3)
    reasons: dict[str, str]
    mode: Literal["ranked", "practice"] = "practice"


def _public_entry(row):
    entry = {
        key: row.get(key)
        for key in (
            "session_date", "mode", "picks", "reasons", "diversified",
            "status", "pick_changes", "return_pct", "rank", "field_size",
            "percentile", "placement", "points", "submitted_at",
        )
    }

    for key in _NUMBERS:
        if entry[key] is not None:
            entry[key] = float(entry[key])

    if entry["pick_changes"]:
        entry["pick_changes"] = {
            symbol: float(value) for symbol, value in entry["pick_changes"].items()
        }

    return entry


@router.get("")
def get_challenge(authorization: str | None = Header(default=None)):
    """The next round, this account's entry for it, and past rounds."""
    user = current_user(authorization)

    try:
        return _challenge_for(user)
    except APIError as exc:
        raise _not_set_up(exc)


def _challenge_for(user):
    client = supabase_api.get_client()

    # Score any finished days first, so results appear as soon as closes exist.
    score_pending(client)

    session = next_session_date()

    rows = (
        client.table("challenge_entries")
        .select("*")
        .eq("user_id", user["id"])
        .order("session_date", desc=True)
        .limit(HISTORY_LIMIT)
        .execute()
        .data
    )

    entries = [_public_entry(row) for row in rows]
    current = next((e for e in entries if e["session_date"] == session.isoformat()), None)
    past = [e for e in entries if e["session_date"] < session.isoformat()]

    latest_scored = next((e for e in past if e["status"] == "scored"), None)

    return {
        "session_date": session.isoformat(),
        "locks_at": lock_time(session).isoformat(),
        "entry": current,
        "past": past,
        "latest_changes": (
            market_changes(client, latest_scored["session_date"])
            if latest_scored
            else {}
        ),
    }


@router.post("/entry")
def save_entry(
    request: EntryRequest,
    authorization: str | None = Header(default=None),
):
    """Save (or change) picks for the next round, until it locks at 09:30."""
    user = current_user(authorization)

    picks = [symbol.strip().upper() for symbol in request.picks]

    if len(set(picks)) != 3:
        raise HTTPException(status_code=400, detail="Each pick must be a different stock.")

    listed = {stock["symbol"] for stock in get_all_stocks()}
    unknown = [symbol for symbol in picks if symbol not in listed]

    if unknown:
        raise HTTPException(
            status_code=400,
            detail=f"Not a listed QSE stock: {', '.join(unknown)}",
        )

    reasons = {key.strip().upper(): value for key, value in request.reasons.items()}

    if set(reasons) != set(picks) or not set(reasons.values()) <= REASONS:
        raise HTTPException(status_code=400, detail="Choose a reason for each pick.")

    session = next_session_date()

    row = {
        "user_id": user["id"],
        "session_date": session.isoformat(),
        "mode": request.mode,
        "picks": picks,
        "reasons": reasons,
        "diversified": len({sector_for(symbol) for symbol in picks}) == 3,
        "status": "pending",
        "pick_changes": None,
        "return_pct": None,
        "rank": None,
        "field_size": None,
        "percentile": None,
        "placement": None,
        "points": None,
        "submitted_at": supabase_api.utc_now(),
        "scored_at": None,
    }

    try:
        saved = (
            supabase_api.get_client()
            .table("challenge_entries")
            .upsert(row, on_conflict="user_id,session_date")
            .execute()
            .data
        )
    except APIError as exc:
        raise _not_set_up(exc)

    return {
        "session_date": session.isoformat(),
        "locks_at": lock_time(session).isoformat(),
        "entry": _public_entry(saved[0] if saved else row),
    }
