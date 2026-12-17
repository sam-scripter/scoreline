"""
settle.py: the daily job that records final scores and grades predictions.

For every stored fixture that finished (kick-off more than 3 hours ago, within
the last 30 days) and has no result yet:
  1. fetch its final score through the adapter,
  2. grade every market of its last prediction (win / lose / push),
  3. save both in the results table.
Matches whose results aren't published yet are simply tried again next day.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .db import connect
from .grading import grade
from .model_adapter import fetch_results

log = logging.getLogger(__name__)

UNSETTLED = """
    SELECT f.id, f.league, f.home, f.away, f.match_date
    FROM fixtures f
    LEFT JOIN results r ON r.fixture_id = f.id
    WHERE r.fixture_id IS NULL
      AND f.kickoff_at < %(now)s - interval '3 hours'
      AND f.kickoff_at > %(now)s - interval '30 days'
"""

LAST_MARKETS = """
    SELECT markets FROM predictions
    WHERE fixture_id = %s ORDER BY generated_at DESC LIMIT 1
"""

INSERT_RESULT = """
    INSERT INTO results (fixture_id, home_goals, away_goals, home_corners, away_corners,
                         home_yellows, away_yellows, home_reds, away_reds, outcomes)
    VALUES (%(fixture_id)s, %(home_goals)s, %(away_goals)s, %(home_corners)s, %(away_corners)s,
            %(home_yellows)s, %(away_yellows)s, %(home_reds)s, %(away_reds)s, %(outcomes)s)
    ON CONFLICT (fixture_id) DO NOTHING
"""


def run_settle(now: datetime | None = None) -> dict:
    """Run one settlement and return its counts. `now` can be set for testing."""
    now = now or datetime.now(timezone.utc)
    stats = {"unsettled": 0, "settled": 0, "waiting": 0}

    with connect() as conn:
        # dict_row: rows come back as dicts ({"id": 1, "league": ...}), not tuples.
        conn.row_factory = dict_row
        run_id = conn.execute(
            "INSERT INTO worker_runs (kind) VALUES ('settle') RETURNING id").fetchone()["id"]
        try:
            matches = conn.execute(UNSETTLED, {"now": now}).fetchall()
            stats["unsettled"] = len(matches)
            results = fetch_results(matches) if matches else {}

            for m in matches:
                result = results.get(m["id"])
                if result is None:
                    stats["waiting"] += 1          # not published yet: try again tomorrow
                    continue
                last = conn.execute(LAST_MARKETS, (m["id"],)).fetchone()
                market_names = [x["market"] for x in last["markets"]] if last else []
                outcomes = {name: grade(name, result) for name in market_names}
                conn.execute(INSERT_RESULT, {
                    "fixture_id": m["id"], **result,
                    # Markets that can't be graded (e.g. corners without corner data) are left out.
                    "outcomes": Jsonb({k: v for k, v in outcomes.items() if v is not None}),
                })
                stats["settled"] += 1

            conn.execute(
                "UPDATE worker_runs SET finished_at = now(), status = 'ok', stats = %s WHERE id = %s",
                (Jsonb(stats), run_id))
        except Exception as exc:
            conn.execute(
                "UPDATE worker_runs SET finished_at = now(), status = 'failed', stats = %s, error = %s "
                "WHERE id = %s", (Jsonb(stats), repr(exc), run_id))
            raise

    log.info("Settlement finished: %s", stats)
    return stats