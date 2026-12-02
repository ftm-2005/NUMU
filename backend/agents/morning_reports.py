"""Morning reports: research every pinned stock once and save the report on
every account that pinned it, so users see a fresh report when they open NUMU.

GitHub often starts scheduled jobs hours late, so the workflow has several start
times overnight. A stock already researched since midnight in Doha is not
researched again, so extra runs cost nothing.

Run from the backend folder:  python -m agents.morning_reports
Runs every morning from .github/workflows/morning-reports.yml.
"""

import sys
import time
from datetime import datetime, timedelta, timezone

from agents.research_agent import research_company
from api import supabase_api
from api.qse_api import get_stock_price


DOHA = timezone(timedelta(hours=3))


def today_start(now=None):
    """Midnight in Doha today."""
    now = now or datetime.now(timezone.utc)
    return now.astimezone(DOHA).replace(hour=0, minute=0, second=0, microsecond=0)


def is_fresh(row, since):
    try:
        at = datetime.fromisoformat(str(row.get("last_researched_at")).replace("Z", "+00:00"))
        return bool(row.get("latest_report")) and at >= since
    except (TypeError, ValueError):
        return False


def pinned_rows(db):
    """symbol -> its rows, one per account that pinned it"""
    rows = (db.table("stock_agents")
            .select("user_id,symbol,last_researched_at,latest_report").execute().data or [])
    grouped = {}
    for r in rows:
        if r.get("symbol"):
            grouped.setdefault(r["symbol"], []).append(r)
    return dict(sorted(grouped.items()))


def share_todays_report(db, symbol, rows, since):
    """True if the stock already has a report from today. Copies it to accounts still missing it."""
    fresh = [r for r in rows if is_fresh(r, since)]
    if not fresh:
        return False
    newest = max(fresh, key=lambda r: datetime.fromisoformat(r["last_researched_at"].replace("Z", "+00:00")))
    for r in rows:
        if not is_fresh(r, since):
            db.table("stock_agents").update({
                "latest_report": newest["latest_report"],
                "last_researched_at": newest["last_researched_at"],
                "status": "researched",
            }).eq("symbol", symbol).eq("user_id", r["user_id"]).execute()
    print(f"[{symbol}] already has today's report, not researched again")
    return True


def refresh(db, symbol):
    stock = get_stock_price(symbol)
    if stock is None:
        print(f"[{symbol}] not on the QSE list, skipped")
        return False
    report = research_company(
        company=stock["company"],
        sector=stock.get("sector") or "Unknown",
        description=stock.get("description")
        or f"{stock['company']} is a company listed on the Qatar Stock Exchange.",
    )
    db.table("stock_agents").update({
        "latest_report": report,
        "last_researched_at": datetime.now(timezone.utc).isoformat(),
        "status": "researched",
    }).eq("symbol", symbol).execute()
    print(f"[{symbol}] saved ({len(report.get('sources') or [])} sources)")
    return True


def main():
    if not supabase_api.is_configured():
        print("SUPABASE_URL / SUPABASE_KEY missing, nothing to do.")
        return 0
    db = supabase_api.get_client()
    symbols = pinned_rows(db)
    since = today_start()
    print(f"{len(symbols)} pinned stocks: {', '.join(symbols) or 'none'}")

    done, skipped, failed = 0, 0, []
    for symbol, rows in symbols.items():
        started = time.time()
        try:
            if share_todays_report(db, symbol, rows, since):
                skipped += 1
                continue
            done += refresh(db, symbol)
        except Exception as exc:          # one stock failing shouldn't stop the rest
            failed.append(symbol)
            print(f"[{symbol}] FAILED: {type(exc).__name__}: {exc}")
        print(f"[{symbol}] {time.time() - started:.0f}s")

    print(f"Done: {done} refreshed, {skipped} already fresh, {len(failed)} failed {failed or ''}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
