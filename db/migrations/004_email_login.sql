-- 004_email_login.sql: log in with email and password instead of phone + SMS code.
--
-- Why: sending SMS codes needs a paid SMS provider we don't have yet. Email +
-- password works today. The phone number is still collected at sign-up (it is
-- needed for M-Pesa later, and phone login can be switched on once SMS is set up),
-- but it is no longer verified, so phone_verified_at becomes optional.
--
-- Additive, like every migration: nothing is dropped. The two DROP NOT NULLs
-- only relax a rule; every existing row still fits.

-- Email becomes the login. Stored lower-case by the app; the unique index is on
-- lower(email) as well, so "Sam@x.com" and "sam@x.com" can never be two accounts.
-- It is a partial index (WHERE email IS NOT NULL) because accounts made with the
-- old phone sign-up have no email; those accounts can no longer log in and can be
-- deleted (they were test accounts).
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email)) WHERE email IS NOT NULL;

-- Set when the person clicks the link in a verification email. Stays NULL until
-- an email provider is set up (see web/src/lib/mail.ts); nothing depends on it yet.
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;

-- Phone numbers are typed in, not confirmed by SMS any more.
ALTER TABLE users ALTER COLUMN phone_verified_at DROP NOT NULL;

-- Sessions remember whether the person ticked "Remember me", so the account page
-- can list "this browser stays logged in for 30 days" honestly.
ALTER TABLE sessions ADD COLUMN remember boolean NOT NULL DEFAULT true;

-- Failed-login counting now goes by email. The old phone column stays for old rows.
ALTER TABLE login_attempts ADD COLUMN email text;
ALTER TABLE login_attempts ALTER COLUMN phone DROP NOT NULL;
CREATE INDEX login_attempts_email_idx ON login_attempts (email, created_at DESC);

-- "Forgot password" links. Like sessions, only a SHA-256 hash of the token is
-- stored, so someone reading the database can't use a pending link.
-- A link works once, for 30 minutes.
CREATE TABLE password_resets (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash   text        NOT NULL UNIQUE,
    expires_at   timestamptz NOT NULL,
    used_at      timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now()
);
-- Used for "links requested for this user in the last hour" (rate limit).
CREATE INDEX password_resets_user_idx ON password_resets (user_id, created_at DESC);
