# JobPilot

[![CI](https://github.com/idanyossi/jobpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/idanyossi/jobpilot/actions/workflows/ci.yml)

A job-search copilot. JobPilot reads your resume and the job postings you save, scores how well each one matches **your real experience**, drafts tailored resume bullets that cite where each claim comes from, and tracks your applications by reading recruiter replies in Gmail.

> Status: early development. The foundation (API, database, migrations, encryption, chunking) is in place. See the [roadmap](docs/ARCHITECTURE.md#roadmap).

## Stack

- **Backend:** Go 1.27, chi, pgx
- **Database:** Postgres 17 + pgvector (relational data and embeddings in one place)
- **Frontend:** React 19 + TypeScript + Vite
- **AI:** retrieval-augmented generation over your own documents, with your own API key (encrypted at rest with AES-256-GCM)

Architecture and design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Run locally

Prerequisites: Go 1.27+, Node 22.22+, Docker, [go-task](#install-go-task-once).

```bash
# 1. One-time setup: git hooks, frontend and root dependencies, Playwright browsers, Go tools
task setup

# 2. Start Postgres + pgvector
docker compose up -d

# 3. Configure the backend (then set JOBPILOT_MASTER_KEY in .env, see the comment there)
cp .env.example .env

# 4. Run the API (applies migrations on startup) on :8080
cd backend
go run ./cmd/api

# 5. In another terminal, run the frontend on :5173
cd frontend
npm run dev
```

Open http://localhost:5173. To check the API through the dev proxy, open http://localhost:5173/api/health: it should answer `{"status":"ok"}`.

## Checks and tests

Every check is a [Task](https://taskfile.dev) (go-task) command defined in [`Taskfile.yml`](Taskfile.yml). CI runs exactly the same tasks, so if `task ci` passes locally, CI should too.

### Install go-task (once)

| OS | Command |
| --- | --- |
| Windows | `winget install Task.Task` (or `scoop install task`, `choco install go-task`) |
| macOS | `brew install go-task` |
| Linux | `snap install task --classic`, or `sh -c "$(curl --location https://taskfile.dev/install.sh)" -- -d -b ~/.local/bin` |
| Any (with Go) | `go install github.com/go-task/task/v3/cmd/task@latest` |

Check it with `task --version`.

### Run the checks

```bash
task --list          # every task with a short description
task ci              # everything CI runs: backend, then frontend

task backend         # go vet + go test
task backend:vet
task backend:test    # DB integration tests run when DATABASE_URL is set, and skip otherwise

task frontend        # npm ci (only when the lockfile changed), lint, build
task frontend:lint
task frontend:build
```

Run them from the repo root (or any folder inside it). In CI (where `CI` is set), `backend:test` also enables Go's race detector. It is off locally because it needs cgo and a C compiler.

### Pre-commit hook

`task setup` installs a [Lefthook](https://lefthook.dev) pre-commit hook ([`lefthook.yml`](lefthook.yml)). On each commit it checks only the staged files: `gofmt` and `golangci-lint` for changed Go packages, and Prettier and oxlint for staged frontend files. Formatters fix what they can and re-stage the result, so the commit holds the formatted file. Lint findings that remain block the commit. The hook runs no tests. Lefthook and its config are repo-level dev tooling (`package.json` at the root), so nothing is installed system-wide.

### CI

One workflow ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every pull request and every push to `main`, with one job per area. The `ci-ok` job is green only when every other job succeeded, and it's the only check `main` requires.

### Branch protection

These are repository settings, so they don't live in a file here:

- The `main` ruleset requires a pull request (0 approvals) and a passing `ci-ok` check, and blocks force pushes and deletion. It has no bypass list, so it applies to admins too.
- Pull requests are squash-merged only, and head branches are deleted automatically after merge.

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

The bundled fonts, Alegreya and Alegreya Sans, are under the SIL Open Font License 1.1; each family's `OFL.txt` is in `frontend/src/assets/fonts/`.
