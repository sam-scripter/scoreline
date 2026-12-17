"""
main.py: the worker's long-running process (what the Docker container runs).

Loads the model once, then runs three things side by side:
  - scheduled jobs (background thread):
      refresh: predict upcoming fixtures, every REFRESH_HOURS (default 6),
               starting immediately;
      settle:  record final scores and grade predictions, daily at SETTLE_AT_UTC
               (default 05:30 UTC = 08:30 Nairobi);
      housekeeping: expire ended subscriptions, delete old sessions and codes, hourly;
  - the job runner (background thread): custom predictions from the website;
  - the /health web server (main thread).
"""
from __future__ import annotations

import logging
import os
import signal
import sys
from datetime import datetime, timezone

from apscheduler.schedulers.background import BackgroundScheduler

from .health import serve_health
from .housekeeping import run_housekeeping
from .jobs import JobRunner
from .model_adapter import Predictor
from .refresh import run_refresh
from .settle import run_settle

log = logging.getLogger("scoreline_worker")


def main() -> None:
    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    # Docker stops a container with SIGTERM. Exit cleanly instead of being killed.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    predictor = Predictor()
    refresh_hours = float(os.environ.get("REFRESH_HOURS", "6"))
    settle_hour, settle_minute = (int(x) for x in os.environ.get("SETTLE_AT_UTC", "05:30").split(":"))

    scheduler = BackgroundScheduler(
        timezone="UTC",
        job_defaults={
            "coalesce": True,             # if runs were missed (e.g. server asleep), run once, not many times
            "max_instances": 1,           # never start a job while its previous run is still going
            "misfire_grace_time": 3600,   # a run up to an hour late still happens
        },
    )
    scheduler.add_job(
        run_refresh, "interval", hours=refresh_hours, args=[predictor],
        id="refresh", next_run_time=datetime.now(timezone.utc),   # first run right away
    )
    scheduler.add_job(run_settle, "cron", hour=settle_hour, minute=settle_minute, id="settle")
    scheduler.add_job(run_housekeeping, "interval", hours=1, id="housekeeping",
                      next_run_time=datetime.now(timezone.utc))
    scheduler.start()

    runner = JobRunner(predictor)
    runner.start()

    log.info("Worker ready (model %s). Refresh every %s h, settle daily at %02d:%02d UTC.",
             predictor.model_version, refresh_hours, settle_hour, settle_minute)
    serve_health(predictor, runner)      # blocks here until the container stops


if __name__ == "__main__":
    main()