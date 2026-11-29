"""Python mirror of packages/shared mnemonic enums."""

from __future__ import annotations

MNEMONICS = (
    "CMD",
    "WL",
    "GP",
    "DES",
    "FA",
    "MACRO",
    "NEWS",
    "HAZ",
    "WX",
    "AIS",
    "AIR",
    "CRYPTO",
    "EQS",
    "COMP",
    "PORT",
    "GEO",
    "CONFLICT",
    "RISK",
    "OVERLAP",
    "SOC",
    "AWARE",
    "THREAT",
    "ASM",
    "EXCH",
    "IDX",
    "FX",
    "OB",
)

RISK_CATEGORIES = ("NATURAL", "GEOPOLITICAL", "MARITIME", "WEATHER")

MNEMONIC_ALIASES = {
    "G": "GP",
    "D": "DES",
    "N": "NEWS",
    "CN": "NEWS",
    "ECO": "MACRO",
    "H": "CMD",
    "HELP": "CMD",
    "WEATHER": "WX",
    "HAZARD": "HAZ",
    "HAZARDS": "HAZ",
    "NATURAL": "HAZ",
    "SHIP": "AIS",
    "VESSEL": "AIS",
    "MARITIME": "AIS",
    "ADSB": "AIR",
    "FLIGHT": "AIR",
    "XBT": "CRYPTO",
    "COIN": "CRYPTO",
    "SCREEN": "EQS",
    "SCREENER": "EQS",
    "PEERS": "COMP",
    "COMPARE": "COMP",
    "PORTFOLIO": "PORT",
    "PF": "PORT",
    "GEOPOLITICAL": "GEO",
    "GEOINT": "GEO",
    "WAR": "CONFLICT",
    "OVERLAY": "RISK",
    "OVERLAPS": "OVERLAP",
    "X": "SOC",
    "SOCIAL": "SOC",
    "HEAT": "AWARE",
    "AWARENESS": "AWARE",
    "ASSESS": "THREAT",
    "ASSESSMENT": "THREAT",
    "EXCHANGE": "EXCH",
    "EXCHANGES": "EXCH",
    "INDEX": "IDX",
    "INDICES": "IDX",
    "INDEXES": "IDX",
    "FOREX": "FX",
    "CURRENCY": "FX",
    "CCY": "FX",
    "BOOK": "OB",
    "ORDERBOOK": "OB",
    "TAPE": "OB",
    "TRADES": "OB",
}


def resolve_mnemonic(token: str) -> str | None:
    upper = token.strip().upper()
    if upper in MNEMONICS:
        return upper
    return MNEMONIC_ALIASES.get(upper)
