-- Matches (#81, ADR-0005): how well a Job posting fits its owner's
-- Experience. A posting has one row here from the moment it is saved. The
-- pending rows are the queue, claimed as experience_lines are (0004).
CREATE TABLE matches (
    id             BIGSERIAL PRIMARY KEY,
    user_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_posting_id BIGINT NOT NULL UNIQUE REFERENCES job_postings(id) ON DELETE CASCADE,
    status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
    queued_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    claim          TEXT,
    claimed_until  TIMESTAMPTZ,
    failure        TEXT,          -- why it failed, as a sentence for the user

    -- The result. The score is NULL when the posting has no Requirements.
    score          INT CHECK (score BETWEEN 0 AND 100),
    model          TEXT,          -- the model that judged it
    finished_at    TIMESTAMPTZ,
    lines_missed   INT NOT NULL DEFAULT 0, -- lines that had no vector to search

    -- What the result was made from, to tell later whether it is out of date
    -- (#85): a hash of the posting's text, and one of the IDs of all the
    -- user's Experience lines. A line's ID stands for its content, because
    -- replacing a document keeps the IDs of unchanged lines only (#80), and
    -- embedding a line again doesn't change its ID.
    posting_hash    TEXT,
    experience_hash TEXT,

    CONSTRAINT matches_claim_expires CHECK ((claim IS NULL) = (claimed_until IS NULL)),
    CONSTRAINT matches_only_pending_claimed CHECK (claim IS NULL OR status = 'pending'),
    CONSTRAINT matches_failed_has_reason CHECK ((status = 'failed') = (failure IS NOT NULL)),
    CONSTRAINT matches_ready_has_result CHECK (status <> 'ready' OR
        (model IS NOT NULL AND finished_at IS NOT NULL AND posting_hash IS NOT NULL AND experience_hash IS NOT NULL))
);
CREATE INDEX matches_pending_idx ON matches (queued_at, id) WHERE status = 'pending';
CREATE INDEX matches_user_idx ON matches (user_id);

-- What the posting asks for, in its order, and the verdict on each.
CREATE TABLE match_requirements (
    id        BIGSERIAL PRIMARY KEY,
    match_id  BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    position  INT NOT NULL,
    text      TEXT NOT NULL,
    must_have BOOLEAN NOT NULL,
    verdict   TEXT NOT NULL CHECK (verdict IN ('shown', 'partly_shown', 'not_shown')),
    reason    TEXT NOT NULL DEFAULT '', -- the model's sentence about the cited lines
    UNIQUE (match_id, position),
    CHECK (verdict <> 'not_shown' OR reason = '')
);

-- The Experience lines a Match reason rests on: references, never their text.
CREATE TABLE match_citations (
    requirement_id BIGINT NOT NULL REFERENCES match_requirements(id) ON DELETE CASCADE,
    line_id        BIGINT NOT NULL REFERENCES experience_lines(id) ON DELETE CASCADE,
    position       INT NOT NULL,
    PRIMARY KEY (requirement_id, line_id)
);
CREATE INDEX match_citations_line_idx ON match_citations (line_id);

-- A reason's sentence is written from its cited lines and may repeat their
-- words. So when any of those lines is deleted, however that happens, the
-- sentence goes too.
CREATE FUNCTION forget_match_reason() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE match_requirements SET reason = '' WHERE id = OLD.requirement_id AND reason <> '';
    RETURN NULL;
END $$;
CREATE TRIGGER match_citations_forget_reason AFTER DELETE ON match_citations
    FOR EACH ROW EXECUTE FUNCTION forget_match_reason();

-- Postings saved before this get their match too.
INSERT INTO matches (user_id, job_posting_id, queued_at)
SELECT user_id, id, created_at FROM job_postings;
