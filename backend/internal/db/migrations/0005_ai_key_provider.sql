-- Which provider the sealed AI key in users.llm_api_key_enc belongs to.
-- The key, its hint and the provider are set together or not at all.
ALTER TABLE users
    ADD COLUMN llm_provider TEXT CHECK (llm_provider IN ('openai')),
    ADD CONSTRAINT users_ai_key_whole CHECK (
        (llm_api_key_enc IS NULL AND llm_api_key_hint IS NULL AND llm_provider IS NULL)
        OR (llm_api_key_enc IS NOT NULL AND llm_api_key_hint IS NOT NULL AND llm_provider IS NOT NULL)
    );
