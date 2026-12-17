"""
jobs.py: processes custom prediction requests from the website.

The web app (Phase 3) inserts a row into `jobs` with status 'queued'.
This runner, in its own thread, checks for queued jobs every second, claims
one, runs the model and writes the result back. The web page polls the row
until its status is 'done' or 'failed'.

Using the database as the queue keeps the system small: no extra service
(like Redis) to run, back up or monitor.
"""
from __future__ import annotations

import logging
import threading
import time

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .db import connect
from .model_adapter import Predictor, UnknownTeamError

log = logging.getLogger(__name__)

POLL_SECONDS = 1.0

# Claim the oldest queued job in one atomic statement.
# FOR UPDATE SKIP LOCKED: if another worker is claiming a job at the same
# moment, skip that row instead of waiting, so two workers can never take the
# same job. (We run one worker today; this keeps it correct if we ever run two.)
CLAIM = """
    UPDATE jobs
    SET status = 'running', started_at = now(), attempts = attempts + 1
    WHERE id = (
        SELECT id FROM jobs
        WHERE status = 'queued'
        ORDER BY id
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    RETURNING id, league, home, away
"""

FINISH_OK = """
    UPDATE jobs SET status = 'done', result = %s, finished_at = now() WHERE id = %s
"""

FINISH_FAILED = """
    UPDATE jobs SET status = 'failed', error = %s, finished_at = now() WHERE id = %s
"""


class JobRunner(threading.Thread):
    """A background thread that runs queued custom predictions, one at a time."""

    def __init__(self, predictor: Predictor) -> None:
        # daemon=True: the thread stops automatically when the main process exits.
        super().__init__(name="job-runner", daemon=True)
        self.predictor = predictor
        self.conn: psycopg.Connection | None = None
        self.last_poll = 0.0          # time.time() of the last successful check; shown by /health

    def _connection(self) -> psycopg.Connection:
        """Reuse one connection; open a new one if it was lost (e.g. database restarted)."""
        if self.conn is None or self.conn.closed:
            self.conn = connect()
            self.conn.row_factory = dict_row
        return self.conn

    def run(self) -> None:
        # Jobs left 'running' by a worker that stopped mid-job go back in the queue.
        with connect() as conn:
            requeued = conn.execute(
                "UPDATE jobs SET status = 'queued' WHERE status = 'running'").rowcount
        if requeued:
            log.warning("Re-queued %d interrupted job(s)", requeued)

        log.info("Job runner started")
        while True:
            try:
                job = self._connection().execute(CLAIM).fetchone()
                self.last_poll = time.time()
                if job is None:
                    time.sleep(POLL_SECONDS)
                    continue
                self._process(job)
            except psycopg.OperationalError:
                log.exception("Database connection lost; retrying in 5 s")
                self.conn = None
                time.sleep(5)
            except Exception:  # noqa: BLE001 (the runner must never die)
                log.exception("Unexpected error in job runner")
                time.sleep(5)

    def _process(self, job: dict) -> None:
        conn = self._connection()
        try:
            home, away = self.predictor.resolve(job["league"], job["home"], job["away"])
            result = self.predictor.predict(job["league"], home, away)
            conn.execute(FINISH_OK, (Jsonb(result), job["id"]))
            log.info("Job %s done: %s v %s", job["id"], home, away)
        except UnknownTeamError as exc:
            # The user's input was the problem: give them the reason.
            conn.execute(FINISH_FAILED, (str(exc), job["id"]))
        except Exception:  # noqa: BLE001
            # Our problem: log the details, give the user a plain message.
            log.exception("Job %s failed", job["id"])
            conn.execute(FINISH_FAILED, ("The prediction could not be completed. Please try again later.",
                                         job["id"]))