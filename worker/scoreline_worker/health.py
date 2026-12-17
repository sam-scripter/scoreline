"""
health.py: a tiny web server answering GET /health inside the Docker network.

Used by Docker's healthcheck (docker-compose.yml) and therefore by deploy.sh,
which waits for the worker to report healthy and rolls back if it doesn't.
Not reachable from the internet: the worker publishes no ports.

Healthy (HTTP 200) means: the model is loaded, the job runner thread is alive
and polling, and the database answers. Old or failed refresh runs are REPORTED
but don't make the worker unhealthy: a temporary football-data outage shouldn't
make Docker restart a worker that is otherwise fine.
"""
from __future__ import annotations

import json
import logging
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from psycopg.rows import dict_row

from .db import connect

log = logging.getLogger(__name__)

LAST_RUNS = """
    SELECT DISTINCT ON (kind) kind, status, started_at, finished_at, stats
    FROM worker_runs ORDER BY kind, started_at DESC
"""


def serve_health(predictor, runner, port: int = 8000) -> None:
    """Run the health server in the calling thread, forever."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802 (name required by BaseHTTPRequestHandler)
            if self.path != "/health":
                self.send_error(404)
                return

            body = {"service": "worker", "model_version": predictor.model_version}
            # The runner checks the queue every second; 30 s of silence means it's stuck.
            body["job_runner"] = runner.is_alive() and time.time() - runner.last_poll < 30
            try:
                with connect() as conn:
                    conn.row_factory = dict_row
                    runs = conn.execute(LAST_RUNS).fetchall()
                body["database"] = True
                body["last_runs"] = {r["kind"]: {
                    "status": r["status"],
                    "started_at": r["started_at"].isoformat(),
                    "stats": r["stats"],
                } for r in runs}
            except Exception as exc:  # noqa: BLE001
                body["database"] = False
                body["error"] = str(exc)

            body["status"] = "ok" if body["job_runner"] and body["database"] else "unhealthy"
            payload = json.dumps(body, indent=2).encode()
            self.send_response(200 if body["status"] == "ok" else 503)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *args):
            pass    # Docker checks every 30 s; don't fill the log with those requests

    log.info("Health endpoint on :%d/health", port)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()