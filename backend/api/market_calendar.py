"""QSE trading calendar: weekdays and session times in Doha time.

QSE trades Sunday to Thursday. Picks for a day lock when trading opens
(09:30) and the day's result is known after the close (13:15).
Public holidays are not listed here: a day with no trading simply gets
no closing prices, and rounds for it are cancelled.
"""

from datetime import datetime, time, timedelta, timezone

# Doha is UTC+3 all year (no daylight saving).
DOHA = timezone(timedelta(hours=3))

TRADING_WEEKDAYS = {6, 0, 1, 2, 3}  # Python: Monday=0 ... Sunday=6
MARKET_OPEN = time(9, 30)
MARKET_CLOSE = time(13, 15)


def doha_now(now=None):
    return (now or datetime.now(timezone.utc)).astimezone(DOHA)


def is_trading_day(day):
    return day.weekday() in TRADING_WEEKDAYS


def last_session_date(now=None):
    """The most recent trading day whose session has closed."""
    now = doha_now(now)
    day = now.date()

    if is_trading_day(day) and now.time() >= MARKET_CLOSE:
        return day

    day -= timedelta(days=1)

    while not is_trading_day(day):
        day -= timedelta(days=1)

    return day


def next_session_date(now=None):
    """The trading day that picks made now count for (before it opens)."""
    now = doha_now(now)
    day = now.date()

    if is_trading_day(day) and now.time() < MARKET_OPEN:
        return day

    day += timedelta(days=1)

    while not is_trading_day(day):
        day += timedelta(days=1)

    return day


def lock_time(session_date):
    """When picks for a session lock: 09:30 Doha that day."""
    return datetime.combine(session_date, MARKET_OPEN, tzinfo=DOHA)
