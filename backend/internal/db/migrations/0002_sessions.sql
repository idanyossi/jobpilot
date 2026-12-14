-- Accounts (#53): server-side sessions.

-- Emails are stored lowercased, so "Tal@Example.com" and "tal@example.com"
-- can never be two accounts. The code lowercases; this makes sure.
ALTER TABLE users ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));

-- One row per signed-in browser. The cookie holds a random token; only its
-- SHA-256 is stored, so a leaked copy of this table can't be used to sign in.
CREATE TABLE sessions (
    token_hash   BYTEA PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL,
    -- 30 days after last_seen_at, moved forward as the session is used.
    expires_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
