"""
refresh.py: the scheduled job that keeps predictions up to date.

Every run (every 6 hours by default):
  1. get upcoming fixtures from football-data.co.uk (through the adapter),
  2. predict every fixture that hasn't kicked off yet,
  3. store the prediction, unless it is identical to the last one stored,
  4. log the run in worker_runs.

A failure on one fixture is logged and skipped; it never stops the others.
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from psycopg.types.json import Jsonb

from .db import connect
from .model_adapter import Predictor

log = logging.getLogger(__name__)

# football-data.co.uk publishes kick-off times in UK time.
UK = ZoneInfo("Europe/London")


def kickoff_utc(date_str: str, time_str: str | None) -> datetime:
    """'27/11/2026' + '19:45' (UK time) -> a timezone-aware UTC datetime.

    ZoneInfo handles the UK's switch between GMT and BST automatically.
    A missing time (rare) is treated as midday.
    """
    local = datetime.strptime(f"{date_str} {time_str or '12:00'}", "%d/%m/%Y %H:%M")
    return local.replace(tzinfo=UK).astimezone(timezone.utc)


def content_hash(prediction: dict) -> str:
    """Fingerprint of what the model said, ignoring when it said it.

    Between refreshes, nothing usually changes until new results or new odds
    arrive. Comparing fingerprints lets us store a new row only when the output
    really changed, so history stays meaningful and the table stays small.
    """
    payload = {k: prediction[k] for k in ("model_version", "expected", "markets", "used_fallback")}
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


# Insert the fixture, or update its kick-off time if we already have it,
# and return its id either way.
UPSERT_FIXTURE = """
    INSERT INTO fixtures (league, home, away, match_date, kickoff_at)
    VALUES (%(league)s, %(home)s, %(away)s, %(match_date)s, %(kickoff_at)s)
    ON CONFLICT (league, home, away, match_date)
    DO UPDATE SET kickoff_at = EXCLUDED.kickoff_at, updated_at = now()
    RETURNING id
"""

LAST_HASH = """
    SELECT content_hash FROM predictions
    WHERE fixture_id = %s ORDER BY generated_at DESC LIMIT 1
"""

INSERT_PREDICTION = """
    INSERT INTO predictions
        (fixture_id, model_version, confidence, used_fallback,
         expected, markets, warnings, content_hash)
    VALUES (%(fixture_id)s, %(model_version)s, %(confidence)s, %(used_fallback)s,
            %(expected)s, %(markets)s, %(warnings)s, %(content_hash)s)
"""


def sync_teams(conn, predictor: Predictor) -> int:
    """Replace the teams table with the model's current team lists. Returns the row count.

    Done in one transaction: the website never sees a half-empty list.
    Runs at the start of every refresh, so a model update (new season, new
    league) reaches the custom-prediction form within one refresh.
    """
    rows = [(league, name)
            for league, names in predictor.current_teams_by_league.items()
            for name in sorted(set(names))]
    with conn.transaction():
        conn.execute("DELETE FROM teams")
        with conn.cursor() as cur:
            cur.executemany("INSERT INTO teams (league, name) VALUES (%s, %s)", rows)
    return len(rows)


def run_refresh(predictor: Predictor, now: datetime | None = None) -> dict:
    """Run one refresh and return its counts. `now` can be set for testing."""
    now = now or datetime.now(timezone.utc)
    stats = {"seen": 0, "stored": 0, "unchanged": 0, "started_already": 0,
             "unresolved": 0, "failed": 0}

    with connect() as conn:
        run_id = conn.execute(
            "INSERT INTO worker_runs (kind, model_version) VALUES ('refresh', %s) RETURNING id",
            (predictor.model_version,),
        ).fetchone()[0]

        try:
            stats["teams"] = sync_teams(conn, predictor)
            # His fixture filter works with plain (timezone-less) dates.
            ready, skipped = predictor.upcoming(reference_date=now.replace(tzinfo=None))
            stats["unresolved"] = len(skipped)
            for s in skipped:
                log.warning("Unresolved fixture %s v %s: %s", s["home_raw"], s["away_raw"], s["reason"])

            for f in ready:
                stats["seen"] += 1
                kickoff = kickoff_utc(f["date"], f["time"])
                if kickoff <= now:
                    stats["started_already"] += 1       # no point predicting a match in progress
                    continue
                try:
                    pred = predictor.predict(**f)
                    fingerprint = content_hash(pred)
                    # Fixture row and prediction row are saved together, or not at all.
                    with conn.transaction():
                        fixture_id = conn.execute(UPSERT_FIXTURE, {
                            "league": f["league"], "home": f["home"], "away": f["away"],
                            "match_date": datetime.strptime(f["date"], "%d/%m/%Y").date(),
                            "kickoff_at": kickoff,
                        }).fetchone()[0]
                        last = conn.execute(LAST_HASH, (fixture_id,)).fetchone()
                        if last and last[0] == fingerprint:
                            stats["unchanged"] += 1
                            continue
                        conn.execute(INSERT_PREDICTION, {
                            "fixture_id": fixture_id,
                            "model_version": pred["model_version"],
                            "confidence": pred["confidence"],
                            "used_fallback": pred["used_fallback"],
                            # Jsonb(...) tells psycopg to send these as JSON, not text.
                            "expected": Jsonb(pred["expected"]),
                            "markets": Jsonb(pred["markets"]),
                            "warnings": Jsonb(pred["warnings"]),
                            "content_hash": fingerprint,
                        })
                        stats["stored"] += 1
                except Exception:  # noqa: BLE001 (one bad fixture must not stop the run)
                    stats["failed"] += 1
                    log.exception("Prediction failed for %s v %s", f["home"], f["away"])

            conn.execute(
                "UPDATE worker_runs SET finished_at = now(), status = 'ok', stats = %s WHERE id = %s",
                (Jsonb(stats), run_id),
            )
        except Exception as exc:
            conn.execute(
                "UPDATE worker_runs SET finished_at = now(), status = 'failed', stats = %s, error = %s "
                "WHERE id = %s",
                (Jsonb(stats), repr(exc), run_id),
            )
            raise

    log.info("Refresh finished: %s", stats)
    return stats