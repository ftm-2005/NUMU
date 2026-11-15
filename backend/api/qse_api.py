
import json
import logging
import time
from pathlib import Path
from threading import Lock

from bs4 import BeautifulSoup

from api.sectors import sector_for


DATA_FILE = Path(__file__).resolve().parent.parent / "qse_stocks.html"

# Prices change once a day, so the app keeps them in memory for a few minutes
# instead of asking the database on every request.
CACHE_SECONDS = 300

_cache = {"stocks": None, "loaded_at": 0.0}
_cache_lock = Lock()

log = logging.getLogger(__name__)


def parse_stocks_html(html, source="StockAnalysis"):
    """
    Read the stock table from a StockAnalysis
    "Qatar Stock Exchange" list page.
    """
    soup = BeautifulSoup(html, "html.parser")

    stocks = []

    for table in soup.find_all("table"):
        headers = [
            th.get_text(" ", strip=True).lower()
            for th in table.find_all("th")
        ]

        if not (
            any("symbol" in h for h in headers)
            and any("stock price" in h for h in headers)
        ):
            continue

        for row in table.find_all("tr"):
            cells = row.find_all("td")

            if len(cells) < 7:
                continue

            values = [
                cell.get_text(" ", strip=True)
                for cell in cells
            ]

            try:
                symbol = values[1]
                price = float(
                    values[4].replace(",", "")
                )
            except (ValueError, IndexError):
                continue

            change_text = values[5].replace("%", "")

            try:
                change = float(change_text)
            except ValueError:
                change = None

            stocks.append({
                "symbol": symbol,
                "company": values[2],
                "price": price,
                "currency": "QAR",
                "change_percent": change,
                "market_cap": values[3],
                "revenue": values[6],
                "source": source,
                "price_as_of": None,
                "data_mode": "manual_snapshot"
            })

    if not stocks:
        raise ValueError(
            "No stock rows found. Check saved HTML."
        )

    return stocks


def _stocks_from_file():
    if not DATA_FILE.exists():
        raise FileNotFoundError(
            f"Save the webpage HTML to {DATA_FILE}"
        )

    return parse_stocks_html(
        DATA_FILE.read_text(encoding="utf-8")
    )


def _stocks_from_database():
    """
    Latest daily closes saved by snapshots/update_prices.py.
    None when Supabase is not set up, the table is empty or unreachable,
    so the app falls back to the saved HTML file.
    """
    # Imported here: supabase_api -> simulation -> qse_api would be circular.
    from api import supabase_api

    if not supabase_api.is_configured():
        return None

    try:
        rows = (
            supabase_api.get_client()
            .table("stock_prices")
            .select("*")
            .order("symbol")
            .execute()
            .data
        )
    except Exception as exc:
        log.warning("Could not read stock_prices, using saved file: %s", exc)
        return None

    if not rows:
        return None

    return [
        {
            "symbol": row["symbol"],
            "company": row["company"],
            "price": float(row["price"]),
            "currency": "QAR",
            "change_percent": (
                None
                if row["change_percent"] is None
                else float(row["change_percent"])
            ),
            "market_cap": row["market_cap"],
            "revenue": row["revenue"],
            "source": row["source"],
            "price_as_of": row["price_as_of"],
            "data_mode": "daily_close",
        }
        for row in rows
    ]


def get_all_stocks():
    """
    All QSE stocks with their latest price: the daily closes in Supabase
    when available, otherwise the manually saved StockAnalysis page.
    """
    with _cache_lock:
        fresh = time.monotonic() - _cache["loaded_at"] < CACHE_SECONDS

        if _cache["stocks"] is not None and fresh:
            return _cache["stocks"]

        stocks = _stocks_from_database() or _stocks_from_file()

        for stock in stocks:
            stock["sector"] = sector_for(stock["symbol"])

        _cache["stocks"] = stocks
        _cache["loaded_at"] = time.monotonic()

        return stocks


def clear_price_cache():
    with _cache_lock:
        _cache["stocks"] = None
        _cache["loaded_at"] = 0.0


def price_status():
    """Where the current prices come from, for labels in the app."""
    stocks = get_all_stocks()
    first = stocks[0] if stocks else {}

    return {
        "data_mode": first.get("data_mode", "manual_snapshot"),
        "price_as_of": first.get("price_as_of"),
    }


def get_stock_price(symbol):
    """
    Look up a particular stock by symbol.
    """

    symbol = symbol.strip().upper()

    for stock in get_all_stocks():
        if stock["symbol"] == symbol:
            return stock

    return None


def save_stocks_to_json():
    stocks = _stocks_from_file()

    output_path = (
        Path(__file__).resolve().parent.parent
        / "qse_stocks.json"
    )

    output = {
        "source": "StockAnalysis",
        "data_mode": "manual_snapshot",
        "price_as_of": None,
        "stocks": stocks
    }

    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False),
        encoding="utf-8"
    )

    print(f"Saved {len(stocks)} stocks to {output_path}")

    return output


if __name__ == "__main__":
    stocks = get_all_stocks()

    print(f"Found {len(stocks)} stocks")

    print(json.dumps(
        stocks,
        indent=2,
        ensure_ascii=False
    ))

    print("\nNakilat:")
    print(get_stock_price("QGTS"))
