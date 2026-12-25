-- Vectors of 1024 numbers (#61): the size of qwen3-embedding:0.6b, the local
-- model that is now the default (ADR-0003). It was 1536, OpenAI's.
--
-- A vector can't be turned into one of another size, so every embedded line
-- goes back to waiting, and the worker embeds it again. Failed lines stay
-- failed, with their reason, until their owner presses "Process again".
DROP INDEX experience_lines_embedding_hnsw;

UPDATE experience_lines
SET status = 'pending', embedding = NULL, embedding_model = NULL
WHERE status = 'embedded';

ALTER TABLE experience_lines ALTER COLUMN embedding TYPE vector(1024);

CREATE INDEX experience_lines_embedding_hnsw ON experience_lines USING hnsw (embedding vector_cosine_ops);
