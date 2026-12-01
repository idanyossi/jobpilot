# JobPilot

Job-search copilot: Go API + Postgres/pgvector + React/TypeScript. Architecture: `docs/ARCHITECTURE.md`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for idanyossi/jobpilot, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Checks

Every check runs through go-task (`Taskfile.yml`); CI runs the same tasks. Run `task ci` before opening a PR; `task --list` shows the per-area tasks. The `ci-ok` job is the only required check.

## Working agreement

- **Planning** (grill-with-docs, to-spec, to-tickets) happens in one session, using build-flow stages 1–3 and its tier/model routing.
- **Implementation**: build-flow stage 4 is replaced in this repo by one fresh session per ticket, started on the model in the ticket's **Model** line. Tickets run one at a time by default.
- **Parallel only for separate work**: tickets may run in parallel only when they share no files (including shared config: `Taskfile.yml`, the CI workflow, `package.json` and its lockfile, `go.mod`) and neither depends on the other. Tickets that could conflict run one after another, each branched from the latest `main`.
- **Every PR targets `main`**: never base a PR on another PR's branch (no stacked PRs).
- **One ticket = one branch = one PR**, which the author reviews. Never merge your own PR.
- **Start of a ticket session**: first read the ticket (body and comments), this file, `GLOSSARY.md` and the ADRs the ticket links or touches.
- **End of a ticket session**: a PR whose body says `Closes #<ticket>`, plus a comment on the ticket listing decisions made and deviations from it, so the next session learns them from the tracker.
- **Long sessions**: if a session grows long, run `/handoff` and continue in a new session.
- **Failed tickets**: retry in a new session one model tier up (haiku → sonnet → opus).
