# JobPilot Architecture

JobPilot is a job-search copilot. It reads your resume and the job postings you save, scores how well each posting matches your real experience, drafts tailored resume bullets grounded in that experience, and tracks your applications by reading recruiter replies in Gmail.

## High-level view

```
┌──────────────────────┐        HTTPS / JSON + SSE        ┌──────────────────────────┐
│  Frontend (React+TS) │ ───────────────────────────────▶ │  API server (Go, cmd/api)│
│  Vite, React Router  │                                  │  chi router, pgx         │──┐
└──────────────────────┘                                  └────────────┬─────────────┘  │
                                                                       │ enqueue jobs   │
                                                                       ▼                │
┌──────────────────────┐   poll jobs table (SKIP LOCKED)  ┌──────────────────────────┐  │
│ Worker (Go, cmd/     │ ◀─────────────────────────────── │  Postgres 17 + pgvector  │  │
│ worker) — later      │ ───────────────────────────────▶ │  relational + embeddings │  │
└─────────┬────────────┘                                  └──────────────────────────┘  │
          │ user's own API key (encrypted at rest)                                      │
          ▼                                                                             │
   LLM / embedding provider, Gmail API (OAuth)  ◀───────────────────────────────────────┘
                                                   sync RAG queries, with the user's key
```

One database holds both relational data and vectors (pgvector). That keeps ops simple and lets a single SQL query join "Experience lines similar to this job posting" with "Experience lines that belong to this user".

## Components

| Component | Path | Responsibility |
|---|---|---|
| API server | `backend/cmd/api` | HTTP API, auth, CRUD, sync RAG queries |
| Embedding worker | `backend/internal/experience` (`worker.go`, `queue.go`) | Embeds waiting Experience lines; a goroutine inside the API server for now |
| Worker | `backend/cmd/worker` (planned) | Background jobs in their own process: embedding, Gmail sync, scheduled digests |
| Config | `backend/internal/config` | Env-based config, validated at startup |
| DB | `backend/internal/db` | pgx pool + embedded SQL migrations |
| Secrets | `backend/internal/secrets` | AES-256-GCM encryption of user API keys and OAuth tokens |
| RAG | `backend/internal/rag` | Word-window chunker, embedding interface, and its two real embedders: `rag/ollama` (local, the default) and `rag/openai` |
| Matching | `backend/internal/matching` | Matches: the queue (`queue.go`), its worker, the steps and prompts (`judge.go`), the score, and the fake model |
| Language model | `backend/internal/llm`, `backend/internal/models` | The interface to a model that answers in JSON, and the one place that names providers (`JOBPILOT_MATCHER`) |
| Experience | `backend/internal/experience` | Experience documents, the splitter that turns them into Experience lines, and the search over them (`search.go`) |
| HTTP | `backend/internal/server` | Router, middleware, handlers |
| Frontend | `frontend/` | Dashboard, application kanban, posting view, resume editor |

## Data model (initial)

- `users`: account, password hash, encrypted LLM API key
- `documents`: user-owned Experience text (resumes and project write-ups)
- `experience_lines`: an Experience document split into citable lines (a bullet or a short paragraph, with its section heading), each with a status (pending, embedded, failed), an `embedding vector(1024)` with the model that made it, and an HNSW index. Its pending rows are the embedding queue. Called `chunks` until #58.
- `job_postings`: saved Job postings (company, title, optional link, pasted text). Called `jobs` until #79. 
- `matches`: one row per job posting, with its status (pending, ready, failed), score, model and hashes of what it was made from. Its pending rows are the match queue.
- `match_requirements`: a match's Requirements with verdict and reason; `match_citations`: which Experience lines a reason cites, by foreign key only.
- `applications`: one row per job posting you applied to (`job_posting_id`), with status (`applied`, `next_round`, `rejected`, `offer`, `withdrawn`)
- `application_events`: status changes and the email that caused them (audit trail)

## Key flows

### 1. Resume ingestion
Paste or upload → store the document → split it into Experience lines (one per bullet or short paragraph, tagged with its heading; the word-window chunker only for very long paragraphs) → embed each line with its heading → store vectors.

The last two steps run in the background (#59). The queue is the `experience_lines` table itself: a line with status `pending` is waiting. A worker:

1. **Claims** up to 32 of one user's waiting lines with `FOR UPDATE SKIP LOCKED`, by writing a random token and a five-minute deadline on them. Workers claiming at the same moment get different lines and never wait for each other.
2. **Embeds** them through the `Embedder` interface (chosen by `JOBPILOT_EMBEDDER`; `internal/embedders` is the one place that names providers), holding no transaction, so a slow model never blocks replacing or deleting a document.
3. **Stores** the vectors with the model's name, or a failure reason for the user, only on lines that still carry its token.

**The default model** is `qwen3-embedding:0.6b` in Ollama, on the same machine (ADR-0003). The interface tells lines from searches, because this model wants searches introduced by an instruction. Ollama is told never to shorten a text: a line over 2,048 tokens fails with a reason instead of being embedded in part. One call may take three minutes, because the model may have to be loaded first; a search gets 20 seconds.

**One bad line:** when the embedder blames a text (too long, or no usable vector came back), the worker embeds that batch's lines again one by one, and only the bad line fails. Other failures, such as Ollama not running, fail the batch at once with a reason that says what to do.

A crashed worker's lines become claimable when the deadline passes; a worker that is shut down gives its lines back at once. Failed lines wait for the user to press "Process again" (`POST /api/experience/documents/{id}/retry`). Replacing a document keeps every line whose section and text are unchanged (same ID, vector, model and status; repeated identical lines are matched one to one, in order), queues the new and changed lines, and queues kept lines that had failed again. It takes the document lock first, like `settle`, so a worker holding a kept line still stores a right vector and the two cannot deadlock. Adding, replacing or retrying wakes the worker; it also looks every 30 seconds. `Worker.Drain` processes everything waiting and returns; the loop and the tests both use it.

### 2. Experience search
`POST /api/experience/search` (#60) embeds the query with the instance's model and returns the user's 10 nearest Experience lines by cosine distance. Job match will retrieve lines the same way.

- **Whose lines:** only the user's own, and only vectors made by the instance's current model.
- **Which index:** Postgres chooses for each search. For a user with a small share of all lines it reads just their lines through the index on `user_id` and sorts them, which is exact. For a user with a large share it walks the HNSW index in order of distance and drops other people's lines, with pgvector's iterative scan so that it goes on until it has enough.
- **Never too few:** if that gives fewer than 10 different lines, a second query ranks all of the user's lines without the HNSW index. An approximate index can stop before it reaches a user's few lines among many, and copies of one line can fill the candidates.
- **No cut-off:** the nearest lines are shown however low their similarity is. In the model comparison, right lines scored from 0.16 and the best line for an unrelated search up to 0.32, so any cut-off that hid the noise would also hide right answers. Only the order means something, not the number itself.
- **Copies:** lines with the same text, ignoring case and spacing, are one result that names every document they are in.
- **Privacy:** the query travels in the request's body, so it stays out of URLs and logs.

### 3. Job match
Saving a posting queues its match in the same transaction (#81, ADR-0005). The `matches` table is the queue, with claims, tokens and deadlines as in flow 1, and its own goroutine, so a slow match never holds up embedding. For each match the worker, holding no transaction:

1. **Lists** the posting's Requirements (at most 12) with the model. Only the posting's text is sent, not its company, title or link.
2. **Searches** the user's 6 nearest Experience lines for each one (`Searcher.SearchAll`, one embedder call).
3. **Judges** the Requirements in groups of four, from their own lines only. Lines carry numbers that are unique in the whole match, so a citation of another Requirement's line is caught.
4. **Checks** each citation and computes the score in code. A posting with no Requirements is ready with no score.

**Untrusted data:** the posting and the lines are JSON inside one `<data>` block. `json.Marshal` escapes `<` and `>`, so no text can close it. What the model returns is decoded strictly, capped, and stripped of control and invisible characters. An answer that doesn't fit is asked for again, three times in all (`Request.Attempt` lets a provider change its seed), then the match fails with a reason. Texts and answers never reach a log.

**Waiting:** a match isn't claimed while the user has lines waiting, or has none that can be searched. That is worked out from the lines each time, not stored, so the match starts by itself: the embedding worker wakes the match worker after each batch. Lines that failed don't hold a match up. It goes ahead with the others and says how many it missed (`lines_missed`).

**Changes meanwhile:** the result, or the failure, is stored only if the posting's text and the user's line IDs are what they were at the claim. Otherwise the match waits again. Locks are taken in one order: user, documents, posting, match. A correction also queues a failed match again, but leaves a ready one.

**Deadlines:** one model call may take 3 minutes and a match 10; a claim lasts 12.

**Deletion:** deleting a line deletes its citations, and a trigger then empties the reason written about it. A reason with no line left isn't shown.

### 4. Grounded resume bullets
For a job, retrieve the relevant Experience lines → the LLM rewrites them as bullets. Every bullet must cite a source line. Bullets without a citation are rejected by the server.

### 5. Gmail sync (worker)
OAuth refresh token (encrypted) → fetch new messages since the last sync → classify them (rejection / next round / other) → match each to an application → write an `application_events` row.

## Security decisions

- **Accounts** (#53): passwords are hashed with argon2id (OWASP's parameters: 19 MiB, 2 passes). Signup is limited to `JOBPILOT_SIGNUP_ALLOWLIST` until the deploy milestone. Login gives one message for an unknown email and a wrong password, after the same hashing work.
- **Rate limits** (#55, ADR-0004): failed logins and signups are limited per IP address and per email, and wrong passwords at Settings per user, in memory and checked before hashing. Over the limit the API answers 429 `too_many_attempts` with `Retry-After`. Configured with `JOBPILOT_LIMIT_*`.
- **Sessions** are server-side: a random 130-bit token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie named `__Host-jobpilot_session`; Postgres keeps only its SHA-256 (`sessions`). They last 30 days from last use, renewed at most hourly, and logout deletes the row. Login replaces any session the browser already had.
- **CSRF**: `SameSite=Lax`, plus Go's `http.CrossOriginProtection` on every `/api` route, which refuses a state-changing request that the browser marks as cross-origin (`Sec-Fetch-Site`, or `Origin` for older browsers). The CORS origins are its only trusted exceptions.

- **BYO API key** is encrypted with AES-256-GCM using a master key from `JOBPILOT_MASTER_KEY`. It is never returned to the client; the UI shows only the last 4 characters.
- **Gmail** uses OAuth with the read-only scope only: JobPilot can’t send, delete or change email. During development the Google app stays in testing mode (up to 100 test users), so no Google security review is needed.
- **Prompt injection**: email bodies and job postings are untrusted. They go to the LLM only as data, inside delimited blocks. The LLM can only return a constrained JSON schema (a label and a short reason), never actions. Side effects such as sending the digest email are performed by code, always to the account owner, and never through their Gmail. How the digest is delivered is decided when it is built.

## Why these choices

| Choice | Alternative | Reason |
|---|---|---|
| Go `net/http` + chi | Gin, Echo | Close to the standard library, so learning carries over |
| pgx | database/sql + lib/pq | Native Postgres types, faster, good pgvector support |
| Hand-written migration runner | goose, migrate | Small and teaches embedding (`embed.FS`); can be swapped later |
| pgvector | Qdrant, Pinecone | One database, transactional, enough for this scale |
| Postgres-backed job queue | Redis, Kafka | No extra infrastructure; `SELECT … FOR UPDATE SKIP LOCKED` |

## Roadmap

1. **Foundation**: API, config, DB, migrations, auth, encrypted API key, resume upload + embedding
2. **Job match**: save a posting, get a score with cited reasons
3. **Gmail sync**: worker, OAuth, classification, application kanban
4. **Grounded bullets**: tailored resume bullets with citations
5. **Polish**: weekly digest email, analytics page, deployed demo
