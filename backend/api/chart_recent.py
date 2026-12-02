"""Prices for every QSE company, from the daily prices NUMU saves in Supabase.

Twelve companies have long saved histories (snapshots/history). For all the
others Claire draws the real prices saved each trading day in price_history.
These start in November 2026 and grow by themselves every trading day.
"""

from __future__ import annotations

import logging
import time
from datetime import date, timedelta

from api.sectors import sector_for

log = logging.getLogger(__name__)

MIN_POINTS = 5        # fewer saved days than this is too little to draw
KEEP_DAYS = 185       # about six months
CACHE_SECONDS = 600

_cache: dict[str, tuple[float, list]] = {}


def _c(short, ar, *aliases, sector=None):
    return {"short": short, "ar": ar, "aliases": [short.lower(), ar, *aliases], "sector": sector}


# Companies beyond the twelve in chart_lesson.py. Aliases include common
# spellings and what speech recognition tends to hear.
MORE_COMPANIES = {
    "ABQK": _c("Ahli Bank", "البنك الأهلي", "ahli", "al ahli", "ahlibank", "الأهلي"),
    "AHCS": _c("Aamal", "أعمال القابضة", "aamal company", "amal company", "aamal holding", "شركة أعمال"),
    "AKHI": _c("Al Khaleej Takaful", "الخليج للتأمين التكافلي", "khaleej takaful", "alkhaleej takaful", "takaful", "الخليج التكافلي"),
    "BEMA": _c("Beema", "بيمه", "damaan islamic insurance", "damaan", "daman islamic", "ضمان للتأمين"),
    "DBIS": _c("Dlala", "دلالة", "dlala brokerage", "dalala"),
    "DHBK": _c("Doha Bank", "بنك الدوحة", "dohabank"),
    "DNDY": _c("Dandy", "داندي", "dandy company", sector="food"),
    "DOHI": _c("Doha Insurance", "الدوحة للتأمين", "doha insurance group"),
    "DUBK": _c("Dukhan Bank", "بنك دخان", "dukhan", "دخان"),
    "ERES": _c("Ezdan", "إزدان", "ezdan holding", "azdan", "izdan"),
    "FALH": _c("Al Faleh", "الفالح", "faleh", "alfaleh", "al faleh educational"),
    "GISS": _c("Gulf International Services", "الخليج الدولية للخدمات", "gulf international", "gis", "الخليج الدولية"),
    "GWCS": _c("GWC", "الخليج للمخازن", "gulf warehousing", "gulf warehouse"),
    "IGRD": _c("Estithmar", "استثمار القابضة", "estithmar holding", "istithmar", "istithmar holding"),
    "IHGS": _c("INMA Holding", "إنماء القابضة", "inma"),
    "MCCS": _c("Mannai", "المناعي", "mannai corporation", "al mannai", "manai"),
    "MCGS": _c("Medicare", "الرعاية الطبية", "medicare group", "مجموعة الرعاية"),
    "MERS": _c("Al Meera", "الميرة", "almeera", "al mira", "almira", "meera", "al mera", "el meera"),
    "MEZA": _c("MEEZA", "ميزة القابضة", "meza", "شركة ميزة", "سهم ميزة"),
    "MFMS": _c("Mosanada", "مساندة", "musanada", "mosanda"),
    "MHAR": _c("Al Mahhar", "المحار", "mahhar", "al mahar", "almahhar", "mahar"),
    "MKDM": _c("Mekdam", "مقدام", "mekdam holding", "mikdam", "miqdam"),
    "MPHC": _c("Mesaieed Petrochemical", "مسيعيد للبتروكيماويات", "mesaieed", "mesaieed petrochemicals", "misaeed", "مسيعيد"),
    "MRDS": _c("Mazaya", "مزايا القابضة", "mazaya real estate", "mazaya qatar", "mazayya", "مزايا قطر", "شركة مزايا", "سهم مزايا"),
    "NLCS": _c("Alijarah", "الإجارة القابضة", "al ijarah", "ijarah", "ijara", "alijarah holding", "الإجارة"),
    "QATI": _c("Qatar Insurance", "قطر للتأمين", "qatar insurance company", "qic"),
    "QCFS": _c("Qatar Cinema", "قطر للسينما", "cinema", "السينما", "qatar cinema and film"),
    "QFBQ": _c("Lesha Bank", "بنك لشا", "lesha", "lisha bank", "qatar first bank", "لشا"),
    "QGMD": _c("Qatari German Medical Devices", "القطرية الألمانية", "qatari german", "qatar german", "german medical", "medical devices"),
    "QGRI": _c("Qatar General Insurance", "القطرية العامة للتأمين", "general insurance", "العامة للتأمين"),
    "QIGD": _c("Qatari Investors Group", "مجموعة المستثمرين القطريين", "investors group", "qatar investors", "qatari investors", "المستثمرين القطريين"),
    "QIIK": _c("QIIB", "الدولي الإسلامي", "qatar international islamic bank", "qatar international islamic", "international islamic", "قطر الدولي الإسلامي"),
    "QIMD": _c("Qatar Industrial Manufacturing", "القطرية للصناعات التحويلية", "industrial manufacturing", "qimc", "الصناعات التحويلية"),
    "QISI": _c("Qatar Islamic Insurance", "القطرية الإسلامية للتأمين", "islamic insurance", "الإسلامية للتأمين"),
    "QLMI": _c("QLM", "كيو إل إم", "qlm life", "qlm insurance"),
    "QNCD": _c("Qatar National Cement", "قطر الوطنية للأسمنت", "national cement", "qatar cement", "الوطنية للأسمنت"),
    "QNNS": _c("Milaha", "ملاحة", "qatar navigation", "melaha", "ملاحة قطر", sector="shipping"),
    "QOIS": _c("Qatar Oman Investment", "القطرية العمانية", "qatar oman", "العمانية للاستثمار"),
    "SIIS": _c("Salam International", "السلام العالمية", "salam international investment", "السلام العالمية للاستثمار"),
    "TQES": _c("Techno Q", "تكنو كيو", "technoq", "techno cue", "tekno q", "qatar electronic systems"),
    "UDCD": _c("United Development", "المتحدة للتنمية", "udc", "united development company"),
    "VFQS": _c("Vodafone Qatar", "فودافون قطر", "vodafone", "voda fone", "vodaphone", "فودافون"),
    "WDAM": _c("Widam", "ودام", "widam food", "wedam", "widham", sector="food"),
    "ZHCD": _c("Zad", "زاد القابضة", "zad holding", "zaad"),
}
for _t, _info in MORE_COMPANIES.items():
    _info["sector"] = _info["sector"] or sector_for(_t)


def saved_closes(tickers: list[str]) -> dict[str, list[tuple[str, float]]]:
    """{ticker: [(date, price), ...]} oldest first. Empty when the database is not reachable."""
    now = time.monotonic()
    missing = [t for t in dict.fromkeys(tickers) if t not in _cache or now - _cache[t][0] > CACHE_SECONDS]
    if missing:
        try:
            from api import supabase_api

            if supabase_api.is_configured():
                found: dict[str, list] = {t: [] for t in missing}
                since = (date.today() - timedelta(days=KEEP_DAYS)).isoformat()
                for start in range(0, len(missing), 6):  # keeps each answer under Supabase's 1000 rows
                    rows = (supabase_api.get_client().table("price_history").select("symbol, trade_date, close")
                            .in_("symbol", missing[start:start + 6]).gte("trade_date", since)
                            .order("trade_date").execute().data)
                    for row in rows or []:
                        found[row["symbol"]].append((str(row["trade_date"])[:10], float(row["close"])))
                for t, values in found.items():
                    _cache[t] = (now, values)
        except Exception as exc:  # old cached prices are better than none
            log.warning("Could not read price_history: %s", exc)
    return {t: _cache[t][1] for t in tickers if t in _cache}
