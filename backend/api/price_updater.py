"""
Daily QSE price refresh.

Downloads the StockAnalysis "Qatar Stock Exchange" list (updated once a day),
checks it, and saves it to Supabase:
- stock_prices: the latest close per company (what the app reads)
- price_history: one close per company per trading day

Run it with snapshots/update_prices.py. The GitHub Actions workflow in
.github/workflows/update-prices.yml runs it every trading day after the close.

Note: StockAnalysis' terms do not allow reusing its data in a public product.
This is a prototype source; swap fetch_stocks() for a licensed feed before launch.
"""

from datetime import datetime, time, timedelta, timezone

import requests

from api.challenge import score_pending
from api.market_calendar import (
    MARKET_OPEN,
    doha_now,
    is_trading_day,
    last_session_date,
)
from api.qse_api import parse_stocks_html


SOURCE_URL = "https://stockanalysis.com/list/qatar-stock-exchange/"
SOURCE_NAME = "StockAnalysis"

# The list has about 55 companies; far fewer means the page changed or broke.
MIN_STOCKS = 40

# If at least this share of stocks is unchanged, treat the page as not updated.
STALE_SHARE = 0.5


# GitHub often starts jobs hours late. From the open until well after the 13:15
# close, the page may show mid-session prices, so nothing is saved then.
SETTLED = time(14, 0)

# The page rounds % changes to two decimals, so a previous close worked out
# from one is exact to about 0.005%, plus the rounding of a small price.
PREV_CLOSE_TOLERANCE = 0.0003


class PriceUpdateError(Exception):
    pass


def fetch_stocks():
    """Download and parse the list page. Raises PriceUpdateError on bad data."""
    try:
        response = requests.get(
            SOURCE_URL,
            headers={"User-Agent": "NUMU-PriceBot/0.1"},
            timeout=30,
        )
        response.raise_for_status()
    except requests.RequestException as exc:
        raise PriceUpdateError(f"Download failed: {exc}") from exc

    try:
        stocks = parse_stocks_html(response.text, source=SOURCE_NAME)
    except ValueError as exc:
        raise PriceUpdateError(str(exc)) from exc

    check_stocks(stocks)
    return stocks


def check_stocks(stocks):
    if len(stocks) < MIN_STOCKS:
        raise PriceUpdateError(
            f"Only {len(stocks)} stocks found (expected {MIN_STOCKS}+). "
            "The page layout may have changed."
        )

    symbols = [stock["symbol"] for stock in stocks]

    if len(set(symbols)) != len(symbols):
        raise PriceUpdateError("The page lists a symbol twice.")

    bad = [stock["symbol"] for stock in stocks if not stock["price"] > 0]

    if bad:
        raise PriceUpdateError(f"Invalid prices for: {', '.join(bad)}")


def _unchanged_share(stocks, stored_rows):
    """
    Share of stocks whose price and % change are exactly the same as the last
    saved day. On a real new trading day almost every % change differs (even
    a stock that didn't trade goes to 0.00%), so a high share means the source
    hasn't published the new day yet, or there was no trading.
    """
    stored = {
        row["symbol"]: (
            float(row["price"]),
            None if row["change_percent"] is None else float(row["change_percent"]),
        )
        for row in stored_rows
    }

    same = sum(
        1
        for stock in stocks
        if stored.get(stock["symbol"]) == (stock["price"], stock["change_percent"])
    )

    return same / len(stocks) if stocks else 1.0


def in_session(now=None):
    """True from the open until today's closes have settled (Doha time)."""
    now = doha_now(now)
    return is_trading_day(now.date()) and MARKET_OPEN <= now.time() < SETTLED


def previous_close(price, change_percent):
    """The close before this one, worked out from the day's % change."""
    if change_percent is None or change_percent <= -100:
        return None
    return float(price) / (1 + float(change_percent) / 100)


def _is_same_session(stocks, stored_rows):
    """
    True when the page still shows the last saved day with small corrections:
    a day's price can be revised, but its previous close can't.
    """
    stored = {
        row["symbol"]: previous_close(row["price"], row["change_percent"])
        for row in stored_rows
    }
    same = compared = 0

    for stock in stocks:
        old = stored.get(stock["symbol"])
        new = previous_close(stock["price"], stock["change_percent"])
        if old and new:
            compared += 1
            same += abs(new / old - 1) <= PREV_CLOSE_TOLERANCE

    return compared > 0 and same / compared >= 0.8


def missing_session(latest_saved, session):
    """The single trading day between the last saved day and this one, or None."""
    day = latest_saved + timedelta(days=1)
    missing = []

    while day < session:
        if is_trading_day(day):
            missing.append(day)
        day += timedelta(days=1)

    return missing[0] if len(missing) == 1 else None


def missing_day_rows(stocks, closes, day):
    """
    Closes for a trading day the source never showed (Sundays: the page only
    moves on once Monday's prices are in). Each is today's previous close, and
    its % change is measured from the close saved before it (`closes`).
    Empty when the market was shut that day.
    """
    rows = []
    unchanged = 0

    for stock in stocks:
        before = closes.get(stock["symbol"])
        close = previous_close(stock["price"], stock["change_percent"])

        if not before or not close:
            continue

        unchanged += abs(close / before - 1) <= PREV_CLOSE_TOLERANCE
        rows.append({
            "symbol": stock["symbol"],
            "trade_date": day.isoformat(),
            "close": round(close, 3),
            "change_percent": round((close / before - 1) * 100, 2),
            "source": f"{SOURCE_NAME} (previous close)",
        })

    if not rows or unchanged / len(rows) >= STALE_SHARE:
        return []

    return rows


def refresh_prices(dry_run=False, now=None):
    """
    Fetch today's closes and save them. Returns a short summary dict.
    With dry_run, only fetches and checks: nothing is written.
    """
    stocks = fetch_stocks()
    session = last_session_date(now)

    summary = {
        "stocks": len(stocks),
        "session_date": session.isoformat(),
        "saved": False,
    }

    if dry_run:
        summary["reason"] = "dry run"
        return summary

    from api import supabase_api

    if not supabase_api.is_configured():
        raise PriceUpdateError("SUPABASE_URL and SUPABASE_KEY are not set.")

    client = supabase_api.get_client()

    if in_session(now):
        summary["reason"] = "the market is open or has just closed"
        summary["challenge"] = score_pending(client)
        return summary

    stored = (
        client.table("stock_prices")
        .select("symbol, price, change_percent, price_as_of")
        .execute()
        .data
    )

    if stored and _unchanged_share(stocks, stored) >= STALE_SHARE:
        summary["reason"] = (
            "prices match the last saved day, so the source hasn't "
            "published a new close yet"
        )
        summary["challenge"] = score_pending(client)
        return summary

    latest_saved = max((row["price_as_of"] for row in stored), default=None)

    if latest_saved and (
        latest_saved >= session.isoformat() or _is_same_session(stocks, stored)
    ):
        # Prices moved but the page still shows the last saved day (e.g. a
        # correction that evening): update the closes for that same day.
        session = datetime.fromisoformat(latest_saved).date()
        summary["session_date"] = latest_saved
    elif latest_saved:
        last_day = datetime.fromisoformat(latest_saved).date()
        gap = missing_session(last_day, session)

        if gap:
            closes = {
                row["symbol"]: float(row["price"])
                for row in stored
                if row["price_as_of"] == latest_saved
            }
            rows = missing_day_rows(stocks, closes, gap)

            if rows:
                client.table("price_history").upsert(
                    rows, on_conflict="symbol,trade_date"
                ).execute()
                summary["filled"] = gap.isoformat()

    updated_at = datetime.now(timezone.utc).isoformat()

    client.table("stock_prices").upsert(
        [
            {
                "symbol": stock["symbol"],
                "company": stock["company"],
                "price": stock["price"],
                "change_percent": stock["change_percent"],
                "market_cap": stock["market_cap"],
                "revenue": stock["revenue"],
                "source": SOURCE_NAME,
                "price_as_of": session.isoformat(),
                "updated_at": updated_at,
            }
            for stock in stocks
        ],
        on_conflict="symbol",
    ).execute()

    client.table("price_history").upsert(
        [
            {
                "symbol": stock["symbol"],
                "trade_date": session.isoformat(),
                "close": stock["price"],
                "change_percent": stock["change_percent"],
                "source": SOURCE_NAME,
            }
            for stock in stocks
        ],
        on_conflict="symbol,trade_date",
    ).execute()

    summary["saved"] = True
    summary["challenge"] = score_pending(client)
    return summary
