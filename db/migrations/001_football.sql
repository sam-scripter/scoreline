-- 001_football.sql: the tables the worker fills.
-- Applied once by db/migrate.sh, inside a transaction: all of it or none of it.
-- Rule for every future migration: only ADD (new tables, new nullable columns),
-- because deploy.sh can roll back the code but never the database.

-- One row per match. A match is identified by league + teams + date, so a
-- kick-off time moved within the same day updates the row instead of duplicating it.
CREATE TABLE fixtures (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    league      text        NOT NULL,
    home        text        NOT NULL,   -- the model's team name, after resolving
    away        text        NOT NULL,
    match_date  date        NOT NULL,   -- local date in the fixture file (UK)
    kickoff_at  timestamptz NOT NULL,   -- exact kick-off, stored in UTC
    source      text        NOT NULL DEFAULT 'football-data',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (league, home, away, match_date)
);
-- The dashboard asks "which matches are coming up?": that is a range on kickoff_at.
CREATE INDEX fixtures_kickoff_idx ON fixtures (kickoff_at);

-- One row each time the model's output for a fixture CHANGES.
-- Rows are never updated or deleted: the last one before kick-off is the
-- prediction the public track record will judge.
CREATE TABLE predictions (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fixture_id     bigint      NOT NULL REFERENCES fixtures (id) ON DELETE CASCADE,
    model_version  text        NOT NULL,          -- owner's commit, from model/UPSTREAM_COMMIT
    generated_at   timestamptz NOT NULL DEFAULT now(),
    confidence     double precision,
    used_fallback  boolean     NOT NULL DEFAULT false,
    expected       jsonb       NOT NULL,          -- expected goals, corners, yellow cards
    markets        jsonb       NOT NULL,          -- [{family, market, probability, odds}, ...]
    warnings       jsonb       NOT NULL DEFAULT '[]',
    content_hash   text        NOT NULL           -- fingerprint: skip storing identical output
);
-- "Latest prediction for this fixture" is the most common question.
CREATE INDEX predictions_fixture_latest_idx ON predictions (fixture_id, generated_at DESC);

-- A log of every scheduled job the worker runs, for the admin page and alerts.
CREATE TABLE worker_runs (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind           text        NOT NULL,          -- 'refresh' now; 'settle', 'retrain' later
    model_version  text,
    started_at     timestamptz NOT NULL DEFAULT now(),
    finished_at    timestamptz,
    status         text        NOT NULL DEFAULT 'running'
                   CHECK (status IN ('running', 'ok', 'failed')),
    stats          jsonb       NOT NULL DEFAULT '{}',   -- counts: seen, stored, unchanged...
    error          text
);
CREATE INDEX worker_runs_kind_started_idx ON worker_runs (kind, started_at DESC);