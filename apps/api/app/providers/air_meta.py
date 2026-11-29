"""Callsign-prefix → operator / role / shipping-purpose heuristics for AIR.

Research desk only — inferred from ICAO designators, not flight plans.
"""

from __future__ import annotations

from typing import Any

# ICAO designator → operator meta
# role: cargo | passenger | mixed | unknown
# purpose: brief shipping rationale when cargo-inferred
OPERATORS: dict[str, dict[str, str]] = {
    "FDX": {
        "operator": "FedEx Express",
        "role": "cargo",
        "purpose": "Express parcel / overnight freight",
    },
    "UPS": {
        "operator": "UPS Airlines",
        "role": "cargo",
        "purpose": "Parcel & logistics freighter",
    },
    "GTI": {
        "operator": "Atlas Air",
        "role": "cargo",
        "purpose": "ACMII / heavy freighter charter",
    },
    "CLX": {
        "operator": "Cargolux",
        "role": "cargo",
        "purpose": "Scheduled heavy airfreight",
    },
    "ICV": {
        "operator": "Cargolux Italia",
        "role": "cargo",
        "purpose": "Scheduled heavy airfreight",
    },
    "CAO": {
        "operator": "Air China Cargo",
        "role": "cargo",
        "purpose": "Asia–global freighter network",
    },
    "CKK": {
        "operator": "China Cargo Airlines",
        "role": "cargo",
        "purpose": "Asia freighter network",
    },
    "ABR": {
        "operator": "ASL Airlines",
        "role": "cargo",
        "purpose": "European express / mail freighter",
    },
    "BOX": {
        "operator": "Aerologic",
        "role": "cargo",
        "purpose": "DHL/LH joint express freighter",
    },
    "GEC": {
        "operator": "Lufthansa Cargo",
        "role": "cargo",
        "purpose": "Scheduled belly & freighter freight",
    },
    "DHX": {
        "operator": "DHL (Aero Expreso)",
        "role": "cargo",
        "purpose": "Express parcel network",
    },
    "DHL": {
        "operator": "DHL Aviation",
        "role": "cargo",
        "purpose": "Express parcel network",
    },
    "PAC": {
        "operator": "Polar Air Cargo",
        "role": "cargo",
        "purpose": "Transpacific freighter",
    },
    "MPH": {
        "operator": "Martinair Cargo",
        "role": "cargo",
        "purpose": "KLM freighter affiliate",
    },
    "NCA": {
        "operator": "Nippon Cargo Airlines",
        "role": "cargo",
        "purpose": "Japan–global freighter",
    },
    "CKS": {
        "operator": "Kalitta Air",
        "role": "cargo",
        "purpose": "On-demand heavy freighter",
    },
    "SOO": {
        "operator": "Southern Air",
        "role": "cargo",
        "purpose": "ACMII freighter ops",
    },
    "HHN": {
        "operator": "Hahn Air / cargo ops",
        "role": "mixed",
        "purpose": "Broker / cargo-adjacent ops",
    },
    "QTR": {
        "operator": "Qatar Airways",
        "role": "mixed",
        "purpose": "Passenger + freighter (QR Cargo)",
    },
    # Common passenger designators (role only — no shipping purpose)
    "AAL": {"operator": "American Airlines", "role": "passenger", "purpose": ""},
    "UAL": {"operator": "United Airlines", "role": "passenger", "purpose": ""},
    "DAL": {"operator": "Delta Air Lines", "role": "passenger", "purpose": ""},
    "SWA": {"operator": "Southwest Airlines", "role": "passenger", "purpose": ""},
    "BAW": {"operator": "British Airways", "role": "passenger", "purpose": ""},
    "AFR": {"operator": "Air France", "role": "passenger", "purpose": ""},
    "DLH": {"operator": "Lufthansa", "role": "passenger", "purpose": ""},
    "EZY": {"operator": "easyJet", "role": "passenger", "purpose": ""},
    "RYR": {"operator": "Ryanair", "role": "passenger", "purpose": ""},
    "ACA": {"operator": "Air Canada", "role": "passenger", "purpose": ""},
    "JBU": {"operator": "JetBlue", "role": "passenger", "purpose": ""},
    "ASA": {"operator": "Alaska Airlines", "role": "passenger", "purpose": ""},
    "FFT": {"operator": "Frontier Airlines", "role": "passenger", "purpose": ""},
    "NKS": {"operator": "Spirit Airlines", "role": "passenger", "purpose": ""},
    "VIR": {"operator": "Virgin Atlantic", "role": "passenger", "purpose": ""},
    "UAE": {"operator": "Emirates", "role": "passenger", "purpose": ""},
    "SIA": {"operator": "Singapore Airlines", "role": "passenger", "purpose": ""},
    "CPA": {"operator": "Cathay Pacific", "role": "mixed", "purpose": "Passenger + Cathay Cargo"},
    "ANZ": {"operator": "Air New Zealand", "role": "passenger", "purpose": ""},
    "QFA": {"operator": "Qantas", "role": "passenger", "purpose": ""},
    "JAL": {"operator": "Japan Airlines", "role": "passenger", "purpose": ""},
    "ANA": {"operator": "All Nippon Airways", "role": "passenger", "purpose": ""},
    "KAL": {"operator": "Korean Air", "role": "mixed", "purpose": "Passenger + freighter affiliate"},
    "CES": {"operator": "China Eastern", "role": "passenger", "purpose": ""},
    "CCA": {"operator": "Air China", "role": "passenger", "purpose": ""},
    "CSN": {"operator": "China Southern", "role": "passenger", "purpose": ""},
}

# Freighter type codes often seen in ADS-B type fields
_FREIGHTER_TYPES = {
    "B74F",
    "B77F",
    "B73F",
    "B76F",
    "A30B",
    "A306",
    "A30F",
    "A33F",
    "MD1F",
    "MD11",
    "B752",
    "B744",
}


def designator(callsign: str | None) -> str | None:
    if not callsign:
        return None
    cs = callsign.strip().upper()
    if len(cs) < 3:
        return None
    # Prefer longest known prefix (3 letters typical)
    pref = cs[:3]
    return pref if pref.isalpha() else None


def enrich_aircraft(row: dict[str, Any]) -> dict[str, Any]:
    """Attach operator / role / type / purpose fields to an AIR aircraft dict."""
    out = dict(row)
    cs = out.get("callsign")
    des = designator(cs if isinstance(cs, str) else None)
    meta = OPERATORS.get(des or "", {})
    role = meta.get("role") or ("cargo" if out.get("cargo") else "unknown")
    # Type-code freighter hint upgrades unknown → cargo
    ac_type = out.get("aircraft_type") or out.get("type") or None
    if isinstance(ac_type, str):
        ac_type = ac_type.strip().upper() or None
    else:
        ac_type = None
    if role == "unknown" and ac_type and ac_type in _FREIGHTER_TYPES:
        role = "cargo"
    if role == "unknown" and out.get("cargo"):
        role = "cargo"
    purpose = meta.get("purpose") or ""
    if role == "cargo" and not purpose:
        purpose = "Freighter ops (prefix/type heuristic)"
    if role == "passenger":
        purpose = ""
    out["operator"] = meta.get("operator") or None
    out["role"] = role  # cargo | passenger | mixed | unknown
    out["aircraft_type"] = ac_type
    out["shipping_purpose"] = purpose or None
    out["designator"] = des
    if role == "cargo":
        out["cargo"] = True
    elif role == "passenger":
        out["cargo"] = False
    elif role == "mixed":
        out["cargo"] = True  # treat mixed as cargo-capable for filters
    else:
        out["cargo"] = bool(out.get("cargo"))
    return out
