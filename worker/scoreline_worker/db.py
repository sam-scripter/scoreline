"""
db.py: how the worker connects to PostgreSQL.

DATABASE_URL is set in docker-compose.yml from the values in .env, e.g.
postgresql://scoreline:<password>@db:5432/scoreline  ("db" = the database container).
"""
from __future__ import annotations

import os

import psycopg


def connect() -> psycopg.Connection:
    """Open a new connection.

    autocommit=True: each statement is saved immediately, unless we group
    statements on purpose with `with conn.transaction():`. That makes every
    transaction in the code visible and deliberate.
    """
    return psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)