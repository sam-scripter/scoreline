-- 005_teams.sql: the current teams in each league, as the model names them.
--
-- Filled by the worker on every refresh (worker/scoreline_worker/refresh.py,
-- sync_teams), from the model's current-season lists (promotions and
-- relegations already applied). The website reads it to offer team names in
-- the custom-prediction form, so people pick a name the model knows instead
-- of typing one it may not recognise.
CREATE TABLE teams (
    league      text        NOT NULL,
    name        text        NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (league, name)
);
