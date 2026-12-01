"""Morning reports: research every pinned stock once and save the report on
every account that pinned it, so users see a fresh report when they open NUMU.

Run from the backend folder:  python -m agents.morning_reports
Runs every morning from .github/workflows/morning-reports.yml.
"""

import sys
import time
from datetime import datetime, timezone

from agents.research_agent import research_company
from api import supabase_api
from api.qse_api import get_stock_price


def pinned_symbols(db):
    rows = db.table("stock_agents").select("symbol").execute().data or []
    return sorted({r["symbol"] for r in rows if r.get("symbol")})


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
    symbols = pinned_symbols(db)
    print(f"{len(symbols)} pinned stocks: {', '.join(symbols) or 'none'}")

    done, failed = 0, []
    for symbol in symbols:
        started = time.time()
        try:
            done += refresh(db, symbol)
        except Exception as exc:          # one stock failing shouldn't stop the rest
            failed.append(symbol)
            print(f"[{symbol}] FAILED: {type(exc).__name__}: {exc}")
        print(f"[{symbol}] {time.time() - started:.0f}s")

    print(f"Done: {done} refreshed, {len(failed)} failed {failed or ''}")
    return 1 if failed and not done else 0


if __name__ == "__main__":
    sys.exit(main())
