# JobPilot

[![CI](https://github.com/idanyossi/jobpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/idanyossi/jobpilot/actions/workflows/ci.yml)

A job-search copilot. JobPilot reads your resume and the job postings you save, scores how well each one matches **your real experience**, drafts tailored resume bullets that cite where each claim comes from, and tracks your applications by reading recruiter replies in Gmail.

> Status: early development. The foundation (API, database, migrations, encryption, chunking) is in place. See the [roadmap](docs/ARCHITECTURE.md#roadmap).

## Stack

- **Backend:** Go 1.25, chi, pgx
- **Database:** Postgres 17 + pgvector (relational data and embeddings in one place)
- **Frontend:** React 19 + TypeScript + Vite
- **AI:** retrieval-augmented generation over your own documents, with your own API key (encrypted at rest with AES-256-GCM)

Architecture and design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Run locally

Prerequisites: Go 1.25+, Node 22+, Docker.

```bash
# 1. Start Postgres + pgvector
docker compose up -d

# 2. Configure the backend (then set JOBPILOT_MASTER_KEY in .env, see the comment there)
cp .env.example .env

# 3. Run the API (applies migrations on startup) on :8080
cd backend
go run ./cmd/api

# 4. In another terminal, run the frontend on :5173
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The status card should show `API: ok`.

## Tests

```bash
cd backend && go test ./...      # DB integration tests run when DATABASE_URL is set
cd frontend && npm run lint && npm run build
```

## Project layout

```
backend/
  cmd/api/              HTTP server entry point
  internal/config/      env config + .env loader
  internal/db/          pgx pool, embedded SQL migrations
  internal/rag/         chunking, embedder interface
  internal/secrets/     AES-GCM encryption for user API keys / OAuth tokens
  internal/server/      router, middleware, handlers
frontend/               React + TypeScript app
docs/                   architecture and design notes
```

## License

MIT
