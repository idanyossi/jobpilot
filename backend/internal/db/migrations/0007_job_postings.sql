-- Job postings (#79): the unused `jobs` table becomes `job_postings`, with
-- the text of the posting in it. `applications` keeps pointing at it.
--
-- Nothing wrote to `jobs` or to `documents` of kind 'job_posting' before this
-- (the Experience routes never touch that kind), but the migration keeps what
-- a database might hold anyway: a row's text is taken from its linked
-- document before the link is dropped.

ALTER TABLE jobs RENAME TO job_postings;
ALTER SEQUENCE jobs_id_seq RENAME TO job_postings_id_seq;
ALTER INDEX jobs_pkey RENAME TO job_postings_pkey;
ALTER TABLE job_postings RENAME CONSTRAINT jobs_user_id_fkey TO job_postings_user_id_fkey;

-- The pasted text, and when the posting was last corrected.
ALTER TABLE job_postings
    ADD COLUMN text TEXT NOT NULL DEFAULT '',
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
UPDATE job_postings p SET text = d.body, updated_at = p.created_at
FROM documents d WHERE d.id = p.document_id AND d.user_id = p.user_id;

-- Only http and https links are kept (a link is stored and shown, never
-- fetched). Anything else an older row held is dropped.
UPDATE job_postings SET url = NULL WHERE url IS NOT NULL AND url !~* '^https?://';
ALTER TABLE job_postings
    ADD CONSTRAINT job_postings_url_is_http CHECK (url IS NULL OR url ~* '^https?://');

-- The link to a document, and the score and reasons that lived on the row,
-- are not used: a posting's text is its own, and a Match (#81) gets a table.
ALTER TABLE job_postings
    DROP COLUMN document_id,
    DROP COLUMN match_score,
    DROP COLUMN match_reasons;

-- Documents are Experience only now.
DELETE FROM documents WHERE kind = 'job_posting';
ALTER TABLE documents DROP CONSTRAINT documents_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_kind_check CHECK (kind IN ('resume', 'project'));

CREATE INDEX job_postings_user_created_idx ON job_postings (user_id, created_at DESC, id DESC);

-- applications keeps pointing at the same rows; its column and the names
-- derived from it say "job posting" too.
ALTER TABLE applications RENAME COLUMN job_id TO job_posting_id;
ALTER TABLE applications RENAME CONSTRAINT applications_job_id_fkey TO applications_job_posting_id_fkey;
ALTER INDEX applications_user_id_job_id_key RENAME TO applications_user_id_job_posting_id_key;
