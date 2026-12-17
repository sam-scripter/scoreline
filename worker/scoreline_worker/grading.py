"""
grading.py: decide whether each market won, lost or was refunded (push),
given a match's final score.

Used by settle.py. The outcomes are stored with the result, so the public
track record can count wins and losses per market without recomputing.

A note on handicap names, as the model writes them: the number is always the
HOME team's handicap. "AH Home -1" = home team starts at -1.
"AH Away -1" = the away side of that same -1 line, i.e. away team at +1.
(Check: in every prediction "AH Home X" + "AH Away X" add up to 100%.)
The same applies to "Corner Hcp Home/Away X".
"""
from __future__ import annotations

import re

WIN, LOSE, PUSH = "win", "lose", "push"


def _side(diff: float, side: str) -> str:
    """Settle a handicap bet from (home score + home handicap) - away score."""
    if diff == 0:
        return PUSH
    home_wins = diff > 0
    return WIN if (home_wins if side == "Home" else not home_wins) else LOSE


def _over_under(direction: str, total: float, line: float) -> str:
    # Lines end in .5 so a push can't happen, but whole lines are handled anyway.
    if total == line:
        return PUSH
    return WIN if (total > line) == (direction == "Over") else LOSE


def grade(market: str, r: dict) -> str | None:
    """Return "win", "lose", "push", or None if the result lacks the data needed.

    r holds home_goals, away_goals and, when known, home_corners and away_corners.
    """
    hg, ag = r["home_goals"], r["away_goals"]
    hc, ac = r.get("home_corners"), r.get("away_corners")
    corners_known = hc is not None and ac is not None

    simple = {
        "Home": hg > ag, "Draw": hg == ag, "Away": hg < ag,
        "1X": hg >= ag, "X2": hg <= ag, "12": hg != ag,
        "BTTS Yes": hg > 0 and ag > 0, "BTTS No": hg == 0 or ag == 0,
    }
    if market in simple:
        return WIN if simple[market] else LOSE

    if market in ("DNB Home", "DNB Away"):          # draw no bet: stake back on a draw
        return _side(hg - ag, market.split()[1])

    if m := re.fullmatch(r"AH (Home|Away) ([+-]?\d+(?:\.\d+)?)", market):
        return _side(hg + float(m[2]) - ag, m[1])

    if m := re.fullmatch(r"(Over|Under) (\d+(?:\.\d+)?)", market):
        return _over_under(m[1], hg + ag, float(m[2]))

    if not corners_known:
        return None

    if m := re.fullmatch(r"Corners (Over|Under) (\d+(?:\.\d+)?)", market):
        return _over_under(m[1], hc + ac, float(m[2]))

    if m := re.fullmatch(r"(Home|Away) Corners (Over|Under) (\d+(?:\.\d+)?)", market):
        return _over_under(m[2], hc if m[1] == "Home" else ac, float(m[3]))

    if m := re.fullmatch(r"Corner Hcp (Home|Away) ([+-]?\d+(?:\.\d+)?)", market):
        return _side(hc + float(m[2]) - ac, m[1])

    return None