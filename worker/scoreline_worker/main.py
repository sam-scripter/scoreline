"""
main.py: the worker's long-running process (what the Docker container runs).

Phase 1A: load the model once, log that it is ready, then wait.
Phase 1B adds the scheduled fixture refresh, Phase 1C the job runner and /health.
Keeping one process that holds the model in memory is the point: loading
takes seconds, so we do it once and reuse it for every prediction.
"""
from __future__ import annotations

import logging
import signal
import sys
import time

from .model_adapter import Predictor

log = logging.getLogger("scoreline_worker")


def main() -> None:
    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    # Docker stops a container with SIGTERM. Exit cleanly instead of being killed.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    predictor = Predictor()
    log.info("Worker ready (model %s). Waiting for work.", predictor.model_version)
    while True:
        time.sleep(3600)


if __name__ == "__main__":
    main()