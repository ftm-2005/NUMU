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

from datetime import datetime, timezone

import requests

from api.challenge import score_pending
from api.market_calendar import last_session_date
from api.qse_api import parse_stocks_html


SOURCE_URL = "https://stockanalysis.com/list/qatar-stock-exchange/"
SOURCE_NAME = "StockAnalysis"

# The list has about 55 companies; far fewer means the page changed or broke.
MIN_STOCKS = 40

# If at least this share of stocks is unchanged, treat the page as not updated.
STALE_SHARE = 0.5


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

    if latest_saved and latest_saved >= session.isoformat():
        # Prices moved but this session is already recorded (e.g. a second
        # run on the same evening): update the closes for that same day.
        session = datetime.fromisoformat(latest_saved).date()
        summary["session_date"] = latest_saved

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
