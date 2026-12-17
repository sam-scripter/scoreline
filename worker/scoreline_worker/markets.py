"""
markets.py: sorts the model's market names into families.

Why families exist: plans unlock markets by family ("Basic gets double chance"),
not one by one. The model names its markets in plain strings such as "Over 2.5"
or "AH Home -1"; this file is the single place that turns those strings into a
family. If the model owner adds a market, only this file changes.
"""
from __future__ import annotations

# Every family a plan can unlock. Phase 2 stores the same codes in plans.markets.
FAMILIES = (
    "match_result",    # Home / Draw / Away
    "double_chance",   # 1X / X2 / 12
    "draw_no_bet",     # DNB Home / DNB Away
    "goals",           # Over / Under 0.5 to 4.5 total goals
    "btts",            # Both teams to score: Yes / No
    "asian_handicap",  # AH Home -1.5 ... AH Away +1.5
    "corners",         # total, team and handicap corner lines
    "cards",           # expected yellow cards (no bookmaker lines in the data)
)


def family_of(market: str) -> str | None:
    """Return the family of one market name, or None if it is not a sellable market.

    None is returned for helper values the model computes along the way,
    such as "AH Push 0" (the chance a handicap bet is refunded) or
    "exp_total_corners" (an expected count, stored separately).
    """
    if market in ("Home", "Draw", "Away"):
        return "match_result"
    if market in ("1X", "X2", "12"):
        return "double_chance"
    if market.startswith("DNB "):
        return "draw_no_bet"
    if market.startswith("BTTS "):
        return "btts"
    if market.startswith("AH Push"):
        return None
    if market.startswith("AH "):
        return "asian_handicap"
    if "Corner" in market and not market.startswith("exp_"):
        return "corners"
    if market.startswith(("Over ", "Under ")):
        return "goals"
    return None