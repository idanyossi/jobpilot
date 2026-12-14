-- Experience (#58): Experience documents and Experience lines.

-- A replaced document keeps its id and its created_at; updated_at says when
-- its text last changed.
ALTER TABLE documents ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- The `chunks` table becomes `experience_lines`, the glossary's name for the
-- citable unit. Nothing used it yet. Every name derived from "chunks" (the
-- sequence, the keys, the indexes) is renamed too, so the schema never says
-- "chunk".
ALTER TABLE chunks RENAME TO experience_lines;
ALTER SEQUENCE chunks_id_seq RENAME TO experience_lines_id_seq;
ALTER INDEX chunks_pkey RENAME TO experience_lines_pkey;
ALTER TABLE experience_lines RENAME CONSTRAINT chunks_document_id_fkey TO experience_lines_document_id_fkey;
ALTER TABLE experience_lines RENAME CONSTRAINT chunks_user_id_fkey TO experience_lines_user_id_fkey;
ALTER INDEX chunks_embedding_hnsw RENAME TO experience_lines_embedding_hnsw;
ALTER INDEX chunks_user_idx RENAME TO experience_lines_user_idx;

-- A line's place in its document, counted from 0. It was `idx`.
ALTER TABLE experience_lines RENAME COLUMN idx TO position;
ALTER INDEX chunks_document_id_idx_key RENAME TO experience_lines_document_id_position_key;

-- The heading the line sits under ("Kettleby Freight — Senior Backend
-- Engineer, 2023–present"), or '' for lines before the first heading.
ALTER TABLE experience_lines ADD COLUMN section TEXT NOT NULL DEFAULT '';

-- Where the line is in the embedding pipeline (#59): pending until a worker
-- embeds it, then embedded, or failed with the reason in `failure`. Only an
-- embedded line has a vector.
ALTER TABLE experience_lines
    ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'embedded', 'failed')),
    ADD COLUMN failure TEXT,
    ADD CONSTRAINT experience_lines_embedded_has_vector
        CHECK ((status = 'embedded') = (embedding IS NOT NULL));

-- The comment on jobs.match_reasons named the old table.
COMMENT ON COLUMN jobs.match_reasons IS '[{reason, line_ids: [...]}]: each Match reason cites Experience lines';
