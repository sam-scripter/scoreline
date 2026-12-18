"""
housekeeping.py: hourly tidy-up of account data.

  - subscriptions whose access has ended are marked 'expired'
    (access itself is decided from access_until, so this is bookkeeping that
    keeps the status column honest for the admin page and reminders);
  - expired login sessions are deleted;
  - one-time codes and password-reset links older than a day, and login
    attempts older than 30 days, are deleted: they're only needed for
    short-lived checks and rate limits.
"""
from __future__ import annotations

import logging

from .db import connect

log = logging.getLogger(__name__)


def run_housekeeping() -> dict:
    with connect() as conn, conn.transaction():
        stats = {
            "expired_subscriptions": conn.execute(
                "UPDATE subscriptions SET status = 'expired' "
                "WHERE status IN ('trialing', 'active') AND access_until <= now()").rowcount,
            "deleted_sessions": conn.execute(
                "DELETE FROM sessions WHERE expires_at <= now()").rowcount,
            "deleted_codes": conn.execute(
                "DELETE FROM otp_codes WHERE created_at < now() - interval '1 day'").rowcount,
            "deleted_reset_links": conn.execute(
                "DELETE FROM password_resets WHERE created_at < now() - interval '1 day'").rowcount,
            "deleted_login_attempts": conn.execute(
                "DELETE FROM login_attempts WHERE created_at < now() - interval '30 days'").rowcount,
        }
    if any(stats.values()):
        log.info("Housekeeping: %s", stats)
    return stats
