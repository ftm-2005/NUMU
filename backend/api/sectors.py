"""QSE sector for each listed company.

Sector ids match the frontend's sector list (frontend/numu-source/src/data.js).
Used for the Markets sector filter and the challenge's three-sector bonus.
Best-effort mapping of QSE's official sectors; check new listings against
the QSE website and add them here.
"""

SECTORS = {
    # Banks & financial services
    "ABQK": "banks", "CBQK": "banks", "DBIS": "banks", "DHBK": "banks",
    "DUBK": "banks", "IHGS": "banks", "MARK": "banks", "NLCS": "banks",
    "QFBQ": "banks", "QIBK": "banks", "QIIK": "banks", "QNBK": "banks",
    "QOIS": "banks",

    # Industrials
    "AHCS": "industrials", "GISS": "industrials", "IGRD": "industrials",
    "IQCD": "industrials", "MCCS": "industrials", "MHAR": "industrials",
    "MKDM": "industrials", "MPHC": "industrials", "QAMC": "industrials",
    "QEWS": "industrials", "QGMD": "industrials", "QIGD": "industrials",
    "QIMD": "industrials", "QNCD": "industrials", "TQES": "industrials",

    # Consumer goods & services
    "BLDN": "consumer", "FALH": "consumer", "MCGS": "consumer",
    "MERS": "consumer", "MEZA": "consumer", "MFMS": "consumer",
    "QCFS": "consumer", "QFLS": "consumer", "SIIS": "consumer",
    "WDAM": "consumer", "ZHCD": "consumer",

    # Real estate
    "BRES": "realestate", "ERES": "realestate", "MRDS": "realestate",
    "UDCD": "realestate",

    # Telecoms
    "ORDS": "telecoms", "VFQS": "telecoms",

    # Transportation
    "GWCS": "transport", "QGTS": "transport", "QNNS": "transport",

    # Insurance
    "AKHI": "insurance", "BEMA": "insurance", "DOHI": "insurance",
    "QATI": "insurance", "QGRI": "insurance", "QISI": "insurance",
    "QLMI": "insurance",
}


def sector_for(symbol):
    """Sector id, or "other" for a company not in the list yet."""
    return SECTORS.get(str(symbol).strip().upper(), "other")
