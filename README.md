# JobPilot

[![CI](https://github.com/idanyossi/jobpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/idanyossi/jobpilot/actions/workflows/ci.yml)

A job-search copilot. JobPilot reads your resume and the job postings you save, scores how well each one matches **your real experience**, drafts tailored resume bullets that cite where each claim comes from, and tracks your applications by reading recruiter replies in Gmail.

> Status: early development. Accounts, experience documents and search by meaning work; saved job postings get a match, so far from a stand-in model that only compares words. See the [roadmap](docs/ARCHITECTURE.md#roadmap).

## Stack

- **Backend:** Go 1.27, chi, pgx
- **Database:** Postgres 17 + pgvector (relational data and embeddings in one place)
- **Frontend:** React 19 + TypeScript + Vite
- **AI:** search by meaning over your own documents, with a free local model through [Ollama](https://ollama.com) by default, or OpenAI on your own API key (encrypted at rest with AES-256-GCM)

Architecture and design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Run locally

Prerequisites: Go 1.27+, Node 22.22+, Docker, [go-task](#install-go-task-once), and [Ollama with its model](#install-ollama-and-the-model) (or [run without it](#run-without-ollama)).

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

## Choosing the embedding model

An instance embeds every Experience line with exactly one model (see [ADR-0003](docs/adr/0003-one-embedding-model-per-instance-local-first.md)), chosen by `JOBPILOT_EMBEDDER` in `.env`:

| Value | Model | Notes |
| --- | --- | --- |
| `ollama` (default) | `qwen3-embedding:0.6b`, on your own machine | free, no key; lines and searches stay on the machine that runs JobPilot |
| `openai` | OpenAI `text-embedding-3-small`, asked for 1024 numbers | each user's lines and searches go to OpenAI on **their own** key |
| `fake` | none: hash vectors with no meaning | for tests and CI; search finds only a line's exact text |

An unknown value stops the server at startup and lists the valid ones.

### Install Ollama and the model

1. Install Ollama 0.40 or later: `winget install Ollama.Ollama` on Windows, or see [ollama.com/download](https://ollama.com/download). It starts by itself and listens on `127.0.0.1:11434`, which only programs on your computer can reach.
2. Download the model (639 MB, Apache 2.0 licence):

   ```bash
   ollama pull qwen3-embedding:0.6b
   ```

That's all: JobPilot loads the model when it first needs it. It takes about 1 GB of memory (the graphics card's, if you have a suitable one) and is unloaded after five idle minutes. Loading it again takes a few seconds; the very first time after installing can take over a minute.

If Ollama isn't running or the model isn't downloaded, lines are marked failed with a reason that says what to do. Fix it, then press **Process again**; lines aren't retried by themselves.

`JOBPILOT_OLLAMA_URL` changes the address. An API running in Docker needs `http://host.docker.internal:11434` to reach Ollama on the same computer. If you point it at another computer, your lines and searches go there, over plain HTTP unless the address says `https`.

### Run without Ollama

Set `JOBPILOT_EMBEDDER=fake` in `.env`. Everything works except the meaning in search. Tests, CI and the full-stack browser suite never need Ollama.

### The model that works out matches

`JOBPILOT_MATCHER` chooses it, separately from the embedder. For now there is only `fake`, the default: it compares words, and the posting page says its result isn't a real judgement. A local model comes with #83.

### Switch an instance to OpenAI

1. Set `JOBPILOT_EMBEDDER=openai` in `.env` and restart the API.
2. Each user saves their OpenAI key in **Settings → Your AI key**. The key may be a restricted one: it needs the **Model capabilities** permission (to create embeddings); the **List models** permission is optional.
3. Run `task reembed` (see below). Lines embedded by the previous model keep their old vectors, which can’t be compared with OpenAI’s, so search ignores them until they are embedded again. Lines added after the switch embed with OpenAI at once.

A user with no key, or whose key OpenAI refuses or has no credit left, sees their lines marked failed with the reason (and a pointer to Settings where it helps); **Retry** queues them again. Tests never call OpenAI: they use a fake server.

### Re-embed after switching models

Whenever you change `JOBPILOT_EMBEDDER` (to OpenAI, back to Ollama, or to a new local model), the lines already embedded keep vectors of the old model. Restart the API with the new setting first, then run:

```bash
task reembed
```

It reads the same `.env` as the API (it needs only `DATABASE_URL` and the embedder settings, not the master key), puts every embedded line made by a different model back in the queue, and prints how many it queued. Running it again changes nothing and says so. The running API’s worker notices the queued lines within 30 seconds, because the command is a separate process; users can keep working meanwhile. Until a line is embedded again it is missing from search, and the Experience page still lists it as ready: it reads “ready” when it has a vector, not when the vector is from the current model.

Failed lines are left alone, because a failed line has no vector and so no model: the command reports how many there are, and their owners press **Process again**. With OpenAI, users with no key saved will see their re-queued lines fail with a pointer to Settings, as for any new line.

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
task ci              # everything CI runs: backend, frontend, e2e, docker

task backend         # fmt, vet, lint, test, vuln
task backend:fmt     # fails on unformatted Go files
task backend:vet
task backend:lint    # golangci-lint
task backend:test    # tests with coverage
task backend:vuln    # govulncheck

task frontend        # format, lint, typecheck, test, build
task frontend:format # Prettier check
task frontend:lint   # oxlint
task frontend:typecheck
task frontend:test   # Vitest with coverage
task frontend:build

task e2e             # both browser suites below
task e2e:install     # download the Playwright browsers (large)
task e2e:test        # faked API: Chromium, Firefox, WebKit; axe in Chromium
task e2e:fullstack   # real API + Postgres in Docker, Chromium (flags after --, e.g. -- --workers=2)

task docker          # build, smoke
task docker:build    # build the backend image
task docker:smoke    # run the image and require /api/health to answer ok
```

Run them from the repo root (or any folder inside it). The frontend and e2e tasks run `npm ci` in `frontend/` first when needed.

- **Database tests** need `DATABASE_URL` in the environment (the tasks don't read `.env`). Without it they are skipped locally, but fail in CI (where `CI` is set).
- **Full-stack e2e:** `e2e:fullstack` starts its own Postgres container, the Go API (`JOBPILOT_EMBEDDER=fake`, `JOBPILOT_MATCHER=fake`, test signup allowlist) and Vite on free ports, and removes what it started. It needs Docker, Go and Node, and no database of yours. Pin a port with `E2E_WEB_PORT`, `E2E_API_PORT` or `E2E_DB_PORT`. Tests live in `frontend/e2e-fullstack/`; each signs up its own account (`accounts.ts`).
- **Race detector:** in CI, `backend:test` also enables Go's race detector. It is off locally because it needs cgo and a C compiler.
- **Docker:** the `docker` tasks, and so `task ci`, need a running Docker daemon. `docker:smoke` also needs a database: by default the one from `docker compose up -d`, or set `SMOKE_DATABASE_URL`.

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
  internal/experience/  Experience documents and lines, the embedding queue and its worker
  internal/rag/         chunking, embedder interface (rag/ollama: the local model; rag/openai: the user's own key)
  internal/embedders/   picks the instance's embedder from JOBPILOT_EMBEDDER
  internal/matching/    matches: queue, worker, prompts, score, fake model
  internal/models/      picks the instance's language model from JOBPILOT_MATCHER
  internal/secrets/     AES-GCM encryption for user API keys / OAuth tokens
  internal/server/      router, middleware, handlers
frontend/               React + TypeScript app
docs/                   architecture and design notes
```

## License

MIT

The bundled fonts, Alegreya and Alegreya Sans, are under the SIL Open Font License 1.1; each family's `OFL.txt` is in `frontend/src/assets/fonts/`.
