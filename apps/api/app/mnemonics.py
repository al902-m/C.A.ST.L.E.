"""Python mirror of packages/shared mnemonic enums."""

from __future__ import annotations

MNEMONICS = ("CMD", "WL", "GP", "DES", "FA", "MACRO", "NEWS")

MNEMONIC_ALIASES = {
    "G": "GP",
    "D": "DES",
    "N": "NEWS",
    "CN": "NEWS",
    "ECO": "MACRO",
    "H": "CMD",
    "HELP": "CMD",
}


def resolve_mnemonic(token: str) -> str | None:
    upper = token.strip().upper()
    if upper in MNEMONICS:
        return upper
    return MNEMONIC_ALIASES.get(upper)
