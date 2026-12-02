"""
Refresh QSE prices in Supabase.

    python snapshots/update_prices.py            # fetch and save
    python snapshots/update_prices.py --dry-run  # fetch and check only

Needs SUPABASE_URL and SUPABASE_KEY (backend/.env locally, repository
secrets in GitHub Actions). Exits with an error code when the update fails,
so a failed scheduled run shows up in GitHub.
"""

import argparse
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from api.price_updater import PriceUpdateError, refresh_prices  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Download and check prices without saving them",
    )
    args = parser.parse_args()

    try:
        summary = refresh_prices(dry_run=args.dry_run)
    except PriceUpdateError as exc:
        print(f"Price update failed: {exc}", file=sys.stderr)
        sys.exit(1)

    scored = summary.get("challenge") or {}

    for session_date, result in scored.items():
        print(f"Challenge {session_date}: {result}")

    if summary.get("filled"):
        print(f"Filled in the missing day {summary['filled']}.")

    if summary["saved"]:
        print(
            f"Saved {summary['stocks']} closing prices "
            f"for {summary['session_date']}."
        )
    else:
        print(
            f"Nothing saved ({summary['reason']}). "
            f"Checked {summary['stocks']} stocks, "
            f"session {summary['session_date']}."
        )


if __name__ == "__main__":
    main()
