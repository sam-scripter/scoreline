-- 003_accounts.sql: user accounts, sessions, one-time codes, plans and subscriptions.
-- Additive only, like every migration.

-- One row per person. The phone number is the identity: it receives the
-- one-time codes and limits free trials to one per number.
CREATE TABLE users (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    phone              text        NOT NULL UNIQUE,   -- E.164, e.g. +254712345678
    email              text,
    password_hash      text        NOT NULL,          -- scrypt; never the password itself
    phone_verified_at  timestamptz NOT NULL,          -- accounts only exist after the code is confirmed
    age_confirmed_at   timestamptz NOT NULL,          -- when they ticked "I am 18 or older"
    role               text        NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at         timestamptz NOT NULL DEFAULT now()
);

-- One row per logged-in browser. The cookie holds a random token; the
-- database holds only its SHA-256 hash, so a database leak exposes no
-- usable sessions. Logging out deletes the row.
CREATE TABLE sessions (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash  text        NOT NULL UNIQUE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    ip          text,
    user_agent  text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- SMS one-time codes, for sign-up and password reset. Stored hashed.
-- A code works once, for 10 minutes, with at most 5 guesses.
CREATE TABLE otp_codes (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    phone        text        NOT NULL,
    purpose      text        NOT NULL CHECK (purpose IN ('signup', 'reset')),
    code_hash    text        NOT NULL,
    attempts     integer     NOT NULL DEFAULT 0,
    expires_at   timestamptz NOT NULL,
    consumed_at  timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now()
);
-- Used for "latest code for this phone" and "codes sent in the last hour" (rate limit).
CREATE INDEX otp_codes_phone_idx ON otp_codes (phone, created_at DESC);

-- Every login attempt, for rate limiting (too many failures = wait 15 minutes).
CREATE TABLE login_attempts (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    phone       text        NOT NULL,
    ip          text,
    succeeded   boolean     NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_phone_idx ON login_attempts (phone, created_at DESC);

-- What each plan unlocks. Plan rules live here, not in code: moving a market
-- family between plans is an UPDATE, not a redeploy.
CREATE TABLE plans (
    code             text     PRIMARY KEY,          -- 'free', 'basic', 'pro', 'premium'
    name             text     NOT NULL,
    families         text[]   NOT NULL,             -- market families (worker/markets.py)
    leagues          text[],                        -- NULL = all leagues
    features         text[]   NOT NULL DEFAULT '{}',-- extras: custom_predictions, top_picks, alerts
    price_week_kes   integer,                       -- NULL until the owners set prices
    price_month_kes  integer,
    sort_order       integer  NOT NULL,
    active           boolean  NOT NULL DEFAULT true
);

INSERT INTO plans (code, name, families, leagues, features, sort_order) VALUES
  ('free', 'Free',
     '{match_result}',
     '{"Premier League","La Liga","Serie A"}', '{}', 0),
  ('basic', 'Basic',
     '{match_result,double_chance,draw_no_bet}',
     NULL, '{}', 1),
  ('pro', 'Pro',
     '{match_result,double_chance,draw_no_bet,goals,btts,asian_handicap}',
     NULL, '{model_vs_bookmaker}', 2),
  ('premium', 'Premium',
     '{match_result,double_chance,draw_no_bet,goals,btts,asian_handicap,corners,cards}',
     NULL, '{model_vs_bookmaker,custom_predictions,top_picks,alerts}', 3);

-- Access periods. A free trial is a 'trialing' row on the premium plan;
-- each payment (Phase 4) adds an 'active' row. Access = the newest row whose
-- access_until is still in the future; with none, the user is on Free.
CREATE TABLE subscriptions (
    id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    plan_code     text        NOT NULL REFERENCES plans (code),
    status        text        NOT NULL CHECK (status IN ('trialing', 'active', 'expired')),
    starts_at     timestamptz NOT NULL DEFAULT now(),
    access_until  timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user_idx ON subscriptions (user_id, access_until DESC);

-- Custom prediction jobs now belong to a user (if the user is deleted, keep the job row).
ALTER TABLE jobs
    ADD CONSTRAINT jobs_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL;
