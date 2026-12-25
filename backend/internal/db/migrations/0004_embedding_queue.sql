-- The embedding queue (#59). The queue is experience_lines itself: a line
-- with status 'pending' is waiting to be embedded, so queued work can never
-- outlive, or be missing for, the line it belongs to.

-- Which model made the vector (ADR-0003): vectors from different models
-- can't be compared.
ALTER TABLE experience_lines
    ADD COLUMN embedding_model TEXT,
    ADD CONSTRAINT experience_lines_vector_has_model
        CHECK ((embedding IS NULL) = (embedding_model IS NULL));

-- A worker claims a pending line by writing its own random token here, for a
-- limited time. If the worker's process dies, the claim runs out and another
-- worker can take the line; the token stops the first from storing a late
-- result over the second's.
ALTER TABLE experience_lines
    ADD COLUMN claim TEXT,
    ADD COLUMN claimed_until TIMESTAMPTZ,
    ADD CONSTRAINT experience_lines_claim_expires
        CHECK ((claim IS NULL) = (claimed_until IS NULL)),
    ADD CONSTRAINT experience_lines_only_pending_claimed
        CHECK (claim IS NULL OR status = 'pending');

-- What the claim query reads: only the waiting lines, oldest first.
CREATE INDEX experience_lines_pending_idx ON experience_lines (id) WHERE status = 'pending';
