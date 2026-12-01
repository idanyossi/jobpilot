CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
    id              BIGSERIAL PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    llm_api_key_enc BYTEA,          -- AES-GCM sealed, see internal/secrets
    llm_api_key_hint TEXT,          -- e.g. "…abcd", safe to show in the UI
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Any user-owned source text: resume, project write-ups, job postings.
CREATE TABLE documents (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('resume', 'project', 'job_posting')),
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX documents_user_kind_idx ON documents (user_id, kind);

CREATE TABLE chunks (
    id          BIGSERIAL PRIMARY KEY,
    document_id BIGINT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    idx         INT NOT NULL,
    text        TEXT NOT NULL,
    embedding   vector(1536),       -- NULL until the embedding job runs
    UNIQUE (document_id, idx)
);
CREATE INDEX chunks_embedding_hnsw ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX chunks_user_idx ON chunks (user_id);

CREATE TABLE jobs (
    id            BIGSERIAL PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id   BIGINT REFERENCES documents(id) ON DELETE SET NULL,
    company       TEXT NOT NULL,
    title         TEXT NOT NULL,
    url           TEXT,
    match_score   INT CHECK (match_score BETWEEN 0 AND 100),
    match_reasons JSONB,            -- [{reason, chunk_ids: [...]}]
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE applications (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id     BIGINT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    status     TEXT NOT NULL DEFAULT 'applied'
               CHECK (status IN ('applied', 'next_round', 'rejected', 'offer', 'withdrawn')),
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, job_id)
);

CREATE TABLE application_events (
    id               BIGSERIAL PRIMARY KEY,
    application_id   BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    from_status      TEXT,
    to_status        TEXT NOT NULL,
    source           TEXT NOT NULL CHECK (source IN ('manual', 'gmail')),
    gmail_message_id TEXT,
    note             TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
