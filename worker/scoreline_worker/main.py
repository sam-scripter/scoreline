"""
main.py: the worker's long-running process (what the Docker container runs).

Loads the model once, then runs scheduled jobs in the background:
  - refresh: predict upcoming fixtures, every REFRESH_HOURS (default 6),
    starting immediately when the worker starts.
Phase 1C adds settlement, the custom-prediction job runner and /health.
"""
from __future__ import annotations

import logging
import os
import signal
import sys
import time
from datetime import datetime, timezone

from apscheduler.schedulers.background import BackgroundScheduler

from .model_adapter import Predictor
from .refresh import run_refresh

log = logging.getLogger("scoreline_worker")


def main() -> None:
    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    # Docker stops a container with SIGTERM. Exit cleanly instead of being killed.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    predictor = Predictor()
    refresh_hours = float(os.environ.get("REFRESH_HOURS", "6"))

    # BackgroundScheduler runs jobs in a separate thread, leaving the main
    # thread free (Phase 1C runs the /health web server there).
    scheduler = BackgroundScheduler(
        timezone="UTC",
        job_defaults={
            "coalesce": True,             # if runs were missed (e.g. server asleep), run once, not many times
            "max_instances": 1,           # never start a refresh while the last one is still running
            "misfire_grace_time": 3600,   # a run up to an hour late still happens
        },
    )
    scheduler.add_job(
        run_refresh, "interval", hours=refresh_hours, args=[predictor],
        id="refresh", next_run_time=datetime.now(timezone.utc),   # first run right away
    )
    scheduler.start()
    log.info("Worker ready (model %s). Refresh every %s h.", predictor.model_version, refresh_hours)

    while True:
        time.sleep(3600)


if __name__ == "__main__":
    main()