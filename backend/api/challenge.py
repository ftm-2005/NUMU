"""Daily challenge scoring with real QSE closing prices.

A round is one trading day. Picks lock at 09:30 Doha that day. Once the
day's closes are saved (snapshots/update_prices.py), every entry for that
day is scored:
- return: average daily % change of the 3 picks
- ranked entries are ranked against each other; points follow RULES
- practice entries get a return but no rank or points

If closes for a later day exist but none for this one, the market did not
trade that day (a holiday), so its entries are marked void.

RULES must match `rules` in frontend/numu-source/src/data.js.
"""

from datetime import datetime, timezone

from api.market_calendar import last_session_date

RULES = {
    "entry_points": 10,
    "diversified_bonus": 10,
    "placement": [
        (0.10, 100, "Top 10%"),
        (0.25, 60, "Top 25%"),
        (0.50, 30, "Top half"),
    ],
}

REASONS = {"dividend", "value", "sector", "business", "hunch"}


def placement_for(percentile):
    for up_to, points, label in RULES["placement"]:
        if percentile <= up_to:
            return points, label
    return RULES["entry_points"], "Entered"


def entry_points(percentile, diversified):
    points, label = placement_for(percentile)
    points = max(points, RULES["entry_points"])
    if diversified:
        points += RULES["diversified_bonus"]
    return points, label


def _closes_for(client, session_date):
    rows = (
        client.table("price_history")
        .select("symbol, change_percent")
        .eq("trade_date", session_date)
        .execute()
        .data
    )
    return {
        row["symbol"]: (
            0.0 if row["change_percent"] is None else float(row["change_percent"])
        )
        for row in rows
    }


def _latest_saved_date(client):
    rows = (
        client.table("stock_prices")
        .select("price_as_of")
        .order("price_as_of", desc=True)
        .limit(1)
        .execute()
        .data
    )
    return rows[0]["price_as_of"] if rows else None


def score_session(client, session_date, latest_saved=None):
    """Score (or void) every entry for one trading day. Returns a status word."""
    changes = _closes_for(client, session_date)
    now = datetime.now(timezone.utc).isoformat()

    if not changes:
        if latest_saved and latest_saved > session_date:
            (
                client.table("challenge_entries")
                .update({"status": "void", "scored_at": now})
                .eq("session_date", session_date)
                .eq("status", "pending")
                .execute()
            )
            return "void"
        return "waiting"

    entries = (
        client.table("challenge_entries")
        .select("*")
        .eq("session_date", session_date)
        .neq("status", "void")
        .execute()
        .data
    )

    for entry in entries:
        pick_changes = {symbol: changes.get(symbol, 0.0) for symbol in entry["picks"]}
        entry["pick_changes"] = pick_changes
        entry["return_pct"] = round(sum(pick_changes.values()) / len(pick_changes), 2)

    ranked = [entry for entry in entries if entry["mode"] == "ranked"]

    for entry in entries:
        if entry["mode"] == "ranked":
            rank = 1 + sum(
                1 for other in ranked if other["return_pct"] > entry["return_pct"]
            )
            percentile = rank / len(ranked)
            points, label = entry_points(percentile, entry["diversified"])
            entry.update(
                rank=rank,
                field_size=len(ranked),
                percentile=round(percentile, 4),
                placement=label,
                points=points,
            )
        else:
            entry.update(
                rank=None,
                field_size=None,
                percentile=None,
                placement="Practice",
                points=0,
            )

        entry["status"] = "scored"
        entry["scored_at"] = now

    if entries:
        client.table("challenge_entries").upsert(
            entries, on_conflict="user_id,session_date"
        ).execute()

    return "scored"


def score_pending(client, now=None):
    """Score every closed trading day that still has unscored entries."""
    closed = last_session_date(now).isoformat()

    pending = (
        client.table("challenge_entries")
        .select("session_date")
        .eq("status", "pending")
        .lte("session_date", closed)
        .execute()
        .data
    )

    dates = sorted({row["session_date"] for row in pending})

    if not dates:
        return {}

    latest_saved = _latest_saved_date(client)

    return {
        session_date: score_session(client, session_date, latest_saved)
        for session_date in dates
    }


def market_changes(client, session_date):
    """Every stock's % change on a day, for the round review."""
    return _closes_for(client, session_date)
