-- 002_results_jobs.sql: final scores (for settling predictions) and the
-- custom-prediction job queue. Additive only, like every migration.

-- One row per finished match, written by the daily settlement job.
CREATE TABLE results (
    fixture_id    bigint      PRIMARY KEY REFERENCES fixtures (id) ON DELETE CASCADE,
    home_goals    integer     NOT NULL,
    away_goals    integer     NOT NULL,
    home_corners  integer,                 -- NULL when the source has no corner data
    away_corners  integer,
    home_yellows  integer,
    away_yellows  integer,
    home_reds     integer,
    away_reds     integer,
    -- How every market in the fixture's last prediction turned out:
    -- {"Home": "win", "Over 2.5": "lose", "AH Home 0": "push", ...}
    outcomes      jsonb       NOT NULL DEFAULT '{}',
    source        text        NOT NULL DEFAULT 'football-data',
    settled_at    timestamptz NOT NULL DEFAULT now()
);

-- Custom predictions requested from the website, processed by the worker.
-- The web app INSERTs a 'queued' row; the worker claims it, runs the model
-- and writes the result; the web page polls the row until it is done.
CREATE TABLE jobs (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint,                   -- linked to users in Phase 2
    league       text        NOT NULL,
    home         text        NOT NULL,     -- as the user picked it; resolved by the worker
    away         text        NOT NULL,
    status       text        NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued', 'running', 'done', 'failed')),
    result       jsonb,                    -- the full prediction when done
    error        text,                     -- a readable reason when failed
    attempts     integer     NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL DEFAULT now(),
    started_at   timestamptz,
    finished_at  timestamptz
);
-- A partial index: only queued rows are in it, so finding the next job stays
-- instant however many finished jobs pile up.
CREATE INDEX jobs_queued_idx ON jobs (id) WHERE status = 'queued';