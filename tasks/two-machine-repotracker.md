# RepoTracker Two-Machine Build Plan

Date: Dec 17, 2026

## Mission and Context

Build RepoTracker into a two-machine repository monitor covering Brandon's Windows PC (`Colt-Shine`) and his Linux workstation (`Pendragon`). A shared Rust scanner library powers both a cross-platform CLI (`repotracker`) and the Tauri 2.x desktop app on Colt-Shine. Each machine pushes read-only JSON snapshots to one Cloudflare Worker backed by D1, and a read-only MCP endpoint inside the same Worker lets Claude inspect both machines.

Product goal: "Show me what fell off the radar, on every machine, and let Claude see it too."

This plan extends the original single-machine specification in `tasks/breezy-enchanting-naur.md`, which remains the base spec for the local Tauri desktop experience (SQLite storage, setup wizard, local dashboard, notes, tags).

### Observed Machine Baseline (Dec 17, 2026)

- **GitHub (`wellforce-brandon/RepoTracker`)**: `main` synced through `58156a2` (Tauri 2.x app v1.5.1.0 with React 19, Vite 6, Tailwind v4, SQLite/Drizzle, setup wizard, sequential sync screen, notes/tags, and hidden child processes).
- **Colt-Shine (Windows)**: `rustc 1.98.1`, `cargo 1.98.1`, `git 2.56.1.windows.2`, `node v24.22.3`, `pnpm 10.23.0`. `gh auth status` is valid for `wellforce-brandon`. `npx wrangler whoami` is logged into a single account (`Rememberdafuture@gmail.com's Account`, `rememberdafuture@gmail.com`, ID `4d6f253ea9728a32ddb670e8289f7e2b`). Around 40 folders live under `C:\Github\`. OneDrive copies under `OneDrive\Documents\GitHub` have broken placeholder `.git` directories and must be excluded by default.
- **Pendragon (Fedora 45 Linux, kernel 7.3.9)**: Reachable from Colt-Shine via `ssh pendragon` as Brandon's user. Default interactive shell is `fish` (non-sh commands sent over SSH must account for fish syntax or run via `sh -s`). `rustc 1.98.1` and `cargo 1.98.1` are installed at `/home/brandon/.cargo/bin/`, `git 2.56.1`. Desktop session variables (`XDG_CURRENT_DESKTOP`, `WAYLAND_DISPLAY`, `DISPLAY`) were empty during SSH inspection, indicating headless/CLI-first usage. `~/Repos` has 31 entries, including `tcg` (211 worktrees, 24 stashes, 433 branches, worktrees stored under `~/.cache/`) and `tech-assistant` (~484 untracked files).

---

## Infrastructure Override

The bootstrap template's locked cloud infrastructure (Cloudflare Pages, Northflank, Postgres, Better Auth, Redis) does **not** apply to this project:
- The March plan (`tasks/breezy-enchanting-naur.md`) already overrode it for a local-only Tauri desktop app with SQLite.
- This two-machine architecture adds a single **Cloudflare Worker + D1** on Brandon's **personal free-plan Cloudflare account** (`rememberdafuture@gmail.com`, ID `4d6f253ea9728a32ddb670e8289f7e2b`, no payment method).
- It must never touch or deploy to the Wellforce company Cloudflare account, and must never use the Wellforce MCP hub's Cloudflare toolkit.

---

## Decisions Already Made

| Decision | Choice | Why |
| :--- | :--- | :--- |
| Scanner shape | One Rust library crate used by a CLI and by the Tauri app | Same fields on Windows and Linux; Pendragon needs no GUI |
| Git access | Spawn the `git` CLI, read-only probes, timeouts | Keeps the March plan's approach; handles auth and config for free |
| Data path | Each machine pushes JSON snapshots over HTTPS to a Cloudflare Worker | Works with either machine off; one place for app, hub, and Claude |
| Interim data path | Colt-Shine pulls Pendragon's `scan --json` over `ssh pendragon` | Lets Foundation ship before the Worker exists |
| Store | Cloudflare D1 behind that Worker | Free tier fits; Brandon already uses Cloudflare |
| Cloudflare account | Separate personal account on the free plan, no payment method | Must not touch or bill the Wellforce company account |
| MCP | Read-only remote MCP inside the same Worker, added to Wellforce MCP hub by URL | Hub only reaches remote HTTP servers, so cloud Claude sessions can use it |
| PR data | Fetched once, server side, from GitHub | A PR is the same from any machine; local `gh` tokens are unreliable |
| Attention rules | Computed on the server from latest snapshots | App, MCP, and digests all agree |
| Writes from app | Local machine only, with a confirm prompt | The app never changes another machine's repos |

---

## Reconciled Repository Layout

Because the existing Tauri app lives at the repository root (`src/`, `src-tauri/`, `package.json`, `vite.config.ts`), we keep the frontend and `src-tauri` at root to preserve all existing build, Vitest, Biome, and GitHub Release paths, while turning the repo root into a Cargo workspace:

```text
RepoTracker/
  Cargo.toml                    # Cargo workspace: repotracker-core, repotracker-cli, src-tauri
  Cargo.lock                    # Unified workspace lockfile
  crates/
    repotracker-core/           # Discovery, read-only git probes, snapshot schema, config, outbox, SSH pull
    repotracker-cli/            # Binary `repotracker`: scan, push, outbox, config, schema
  src/                          # Tauri frontend (React 19, Vite 6, Tailwind v4, Drizzle/SQLite)
  src-tauri/                    # Tauri 2.x backend (depends on repotracker-core)
  worker/                       # Phase 2: Cloudflare Worker (TypeScript): ingest API, D1, attention rules, PR sync, MCP
    migrations/                 # D1 SQL migrations
    wrangler.toml               # Pinned to personal Cloudflare account_id
  skills/                       # Phase 3: repo-radar, repo-cleanup-plan, cross-machine-check
  schema/
    snapshot.schema.json        # JSON Schema shared by Rust core and TypeScript Worker
  tasks/                        # Phase-based plans
  CHANGELOG.md
```

### Data Flow

1. `repotracker scan --push` runs on a schedule on each machine (Task Scheduler on Colt-Shine as Brandon's user, systemd user timer on Pendragon).
2. It writes the snapshot to a local outbox, then POSTs it to the Worker in small batches with that machine's bearer token.
3. The Worker stores it in D1, recomputes attention items, and keeps PR data fresh on a cron.
4. The Tauri app on Colt-Shine shows its own machine from a live local scan and other machines from the Worker (or over SSH in Phase 1).
5. The Worker's `/mcp` endpoint serves read-only tools; Brandon adds it to his Wellforce MCP hub as a custom remote MCP by URL.

The JSON Schema file (`schema/snapshot.schema.json`) is the contract between Rust and TypeScript. Rust generates/validates it via `schemars`, and TypeScript validates against it in the Worker.

---

## Scanner and CLI Specification

All scanning logic lives in `repotracker-core` so both `repotracker` CLI and the Tauri app share identical probe behavior.

### CLI Commands

- `repotracker scan --json`: Prints one valid JSON `Snapshot` document to stdout and sends nothing anywhere.
- `repotracker scan --push`: Scans, writes the snapshot to the outbox, then uploads it (Phase 2).
- `repotracker scan --repo <path>`: Scans one repository. `--fetch` runs `git fetch` first with a timeout (off by default).
- `repotracker outbox list` / `repotracker outbox flush`: Lists pending outbox snapshots or uploads anything left in the outbox, oldest first.
- `repotracker config show|set|add-root|remove-root|add-exclude|remove-exclude`: Reads or updates scan roots, machine name, server URL, and excluded paths. Tokens come from `REPOTRACKER_TOKEN` env var or OS keychain, never the config file.
- `repotracker schema`: Outputs `schema/snapshot.schema.json` to stdout.
- Exit codes: `0` ok, `2` partial (some repos failed; listed in JSON with `error`), `1` fatal.

Config and outbox paths:
- Windows: `%APPDATA%\RepoTracker\` (`config.json`, `outbox\`)
- Linux: `~/.config/repotracker/config.json` and `~/.local/share/repotracker/outbox/`

### Discovery

- Walk each scan root to a bounded depth (default `4`) looking for `.git`.
- A `.git` directory is a repository; do not descend into it.
- A `.git` file is a worktree or submodule; skip it (worktrees attach to their parent repo via `git worktree list`, never listed as separate repos).
- Skip excluded paths (defaults: `OneDrive`, `node_modules`, `target`, `.venv`).
- Do not follow symlinks or Windows junctions.

### Per-Repo Probes

All probes are strictly read-only unless `--fetch` is explicitly passed. Every `git` invocation sets `GIT_TERMINAL_PROMPT=0` and `GIT_OPTIONAL_LOCKS=0`, uses a 10s timeout (30s for `--fetch`), and never passes `-c safe.directory=*` unless `--safe-directory` is explicitly requested. Repos scan concurrently with a cap of 8.

1. `git status --porcelain=v2 --branch -z --untracked-files=normal`: Branch, upstream, ahead/behind, staged/unstaged/untracked/conflicted counts, dirty mtime, and modified/untracked plan files under `tasks/` or `plans/` (`*.md`).
2. `git worktree list --porcelain`: Every worktree with path, branch, HEAD, locked, and prunable flags. Probe secondary worktree status (`git status --porcelain=v1 -z --untracked-files=normal`) with bounded concurrency, max worktree probe cap, and time budget so 211 worktrees (like `tcg`) finish well under 60s.
3. `git stash list --format=%gd%x00%ct%x00%s`: Stash index, timestamp, branch, subject. Run **once per repo**, never per worktree.
4. `git for-each-ref refs/heads --format=...`: Uses `%(ahead-behind:<base>)` on git 2.41+ and falls back to `git rev-list --left-right --count` on older git. Gives ahead/behind vs upstream, `[gone]`, ahead/behind vs default branch, committer timestamp, and merged flag.
5. `git log -1 --format=%H%x00%ct%x00%s`: Last commit sha, timestamp, subject (omitted if `redact_subjects` is enabled). `.git/FETCH_HEAD` mtime gives `last_fetch_at`.
6. `git remote get-url origin`: Normalized to lowercase `host/owner/name` (stripping `.git` and mapping SSH/HTTPS forms to the same key).

---

## Snapshot Data Model and Attention Rules

Entities in `schema/snapshot.schema.json`:
- **MachineInfo**: `machine_id` (slug, e.g. `colt-shine`, `pendragon`), `display_name`, `os`, `git_version`, `app_version`.
- **Snapshot**: `schema_version`, `snapshot_id` (UUID v4, for idempotency), `machine`, `scanned_at` (Unix seconds), `duration_ms`, `repo_count`, `error_count`, `repos`.
- **RepoIdentity (`repo_key`)**: Lowercase `host/owner/name` when `origin` remote exists; otherwise `local:<machine_id>:<path>`. Matching `repo_key` across machines powers cross-machine comparison.
- **RepoState**: `repo_key`, `name`, `path`, `remote_url`, `current_branch`, `detached`, `default_branch`, `upstream`, `ahead`, `behind`, `default_behind_origin`, `default_ahead_origin`, `last_commit` (`sha`, `committed_at`, `subject`), `last_fetch_at`, `working_tree` (`staged`, `unstaged`, `untracked`, `conflicted`, `latest_dirty_mtime`, `plan_files`), `worktrees`, `stashes`, `branches`, `error`.
- **PullRequest** (Worker GitHub sync only): `repo_key`, `number`, `title`, `author`, `draft`, `review_state`, `checks_state`, `created_at`, `updated_at`, `url`.
- **AttentionItem** (computed server-side): `kind`, `machine_id`, `repo_key`, `optional worktree/stash ref`, `severity`, `age`, `reason`.

### Storage Design (Phase 2 D1)

D1 keeps one row per repo per snapshot, storing the repo's full state (worktrees, stashes, branches included) in a JSON column. That keeps row writes near ~60 per machine per scan, well within the D1 free plan limit (100,000 rows written/day). A `latest_repo_state` table holds the newest row per `(machine_id, repo_key)` for fast reads.

### Attention Rules (Defaults, Configurable Thresholds)

| Kind | Fires when |
| :--- | :--- |
| Unpushed work | Commits ahead of upstream, or branch with no upstream, newest commit older than 7 days |
| Dirty default branch | Uncommitted changes on default branch older than 7 days (newest changed-file mtime) |
| Old stash | Stash older than 14 days |
| Idle worktree | Worktree with no commit for 30 days, or prunable, or branch already merged |
| Far behind | Default branch more than 20 commits behind origin |
| Loose plan files | Untracked or modified `.md` files under `tasks/` or `plans/` |
| PR waiting | Open PR with no update for 3 days, or failing checks |
| Stale machine | No snapshot from a machine for 2 scan intervals |

Sorted by severity, then age.

---

## Worker, Ingest API, MCP, and Skills (Phase 2 and 3)

- **Ingest**: `POST /v1/snapshots/:snapshot_id/repos` (batches of ~10 repo states to stay under 10 ms CPU limit), then `POST /v1/snapshots/:snapshot_id/complete`. Bearer token auth (`Authorization: Bearer <token>`) checked via SHA-256 hash; token determines `machine_id`. Idempotent (`INSERT ... ON CONFLICT DO NOTHING`). Validate against JSON Schema; never echo D1 errors.
- **Read API**: `GET /v1/machines`, `GET /v1/repos?machine=`, `GET /v1/repos/:repo_key`, `GET /v1/attention`.
- **Cron**: Single trigger every 30 or 60 minutes: sync open PRs from GitHub for seen repos, recompute attention items, apply retention (all snapshots for 14 days, 1 per machine per day for 90 days, then delete).
- **Remote MCP (`/mcp`)**: Streamable HTTP, read-only tools: `list_machines`, `get_overview`, `list_attention`, `list_repos`, `get_repo`, `list_worktrees`, `list_stashes`, `compare_machines`, `list_prs`, `get_history`. Every list tool accepts `limit` and `cursor` and returns `next_cursor` (hub truncates > 100 KB), coerces `null`/missing inputs explicitly, and wraps errors without leaking internals.
- **Skills (`skills/`)**: `repo-radar`, `repo-cleanup-plan`, `cross-machine-check`.

---

## Cloudflare Personal Free-Plan Limits

Account verified via `npx wrangler whoami`: `Rememberdafuture@gmail.com's Account` (`rememberdafuture@gmail.com`, ID `4d6f253ea9728a32ddb670e8289f7e2b`).

| Limit | Free plan | Expected usage |
| :--- | :--- | :--- |
| Worker requests | 100,000/day | A few hundred/day |
| Worker CPU | 10 ms/request | Small batches stay well under |
| D1 rows written | 100,000/day | ~120 per scan round for both machines |
| D1 rows read | 5 million/day | Low with `latest_repo_state` |
| D1 storage | 5 GB | Small with retention |
| Cron triggers | 5/account | 1 |

---

## App Changes (Per-Machine Views)

- **Phase 1**: Machine switcher (`Colt-Shine` and `Pendragon (SSH)`), SSH pull button/auto-pull using `repotracker_core::ssh_pull`, richer `RepoTable` columns (worktrees, stashes, plan files, errors), and `RepoDetailDrawer` sections for worktrees (with search/pagination for 211 entries), stashes, branches (433 entries), dirty breakdown, and loose plan files.
- **Phase 2 and 3**: `All` machine view, stale machine badges, Worker Read API integration, offline SQLite cache with staleness age, Radar tab, side-by-side compare view, `get_history` chart, `redact_subjects` toggle, OS keychain token storage, and optional Linux build.

---

## Guardrails (Ask Brandon First)

Always ask Brandon and wait for his yes before:
- Any `git commit`, `git push`, branch delete, worktree prune, stash drop, or `git clean`.
- Running writes, file copies, or builds on Pendragon (only read-only commands until approved).
- Any `wrangler d1 create`, `wrangler d1 migrations apply --remote`, `wrangler deploy`, or `wrangler secret put`.
- Anything touching the Wellforce Cloudflare account (must never happen).
- Adding the MCP to the Wellforce hub, creating Task Scheduler jobs, or installing systemd user timers.
- Installing system packages or toolchains on either machine.

---

## Open Questions (Defaults Until Answered)

1. Redact commit subjects by default for work/client repos? [Default: off, with per-repo toggle]
2. Does Pendragon have a desktop session, or headless? [Default: CLI + timer only, desktop env vars empty over SSH]
3. Scan interval? [Default: every 30 minutes]
4. Attention thresholds (7, 14, 30 days; 20 behind; 3 days PR)? [Default: use them]
5. What was the "6 unfinished ideas" message that blocked a pull on Colt-Shine? [Default: treat loose plan files as attention items]
6. Which GitHub orgs/users for PR sync? [Default: only repos whose remotes appear in snapshots]
7. Should MCP ever get a write tool like `request_rescan`? [Default: no]
8. Confirm Workers + D1 override for this project? [Default: confirmed in plan]
9. `gh` auth on Colt-Shine? **Verified Dec 17**: valid login for `wellforce-brandon` (`gist`, `read:org`, `repo`, `workflow`).
10. `wrangler` login on Colt-Shine? **Verified Dec 17**: single personal account `rememberdafuture@gmail.com` (`4d6f253ea9728a32ddb670e8289f7e2b`), not Wellforce.

---

## Phases and Acceptance Checks

### Phase 0: Get the Existing Code Safe (Complete)
- Inspected working tree (`58156a2`, clean) and verified `gh` and `wrangler` auth state.
- Pushed 4 local commits (`6ef2fa4..58156a2`) to `origin/main` with Brandon's approval.

### Phase 1: Foundation (Complete)
- Split into Cargo workspace (`repotracker-core`, `repotracker-cli`, `src-tauri`).
- Implement discovery, worktree/stash/branch/plan-file probes, JSON Schema (`schema/snapshot.schema.json`), and `ssh pendragon repotracker scan --json` pull.
- Update Tauri app with machine switcher (`Colt-Shine` / `Pendragon (SSH)`) and drawer sections for worktrees, stashes, branches, and plan files.
- **Verified acceptance checks (Dec 17, 2026)**:
  - Colt-Shine (`C:\Github`): exit `0`, `40` repos, `0` errors, `6707` ms (`17` dirty repos, `45` worktrees, `18` stashes, `9` loose plan files).
  - Pendragon (`~/Repos` via `ssh pendragon repotracker scan --json`): exit `0`, `28` repos, `0` errors, `9349` ms (`10` dirty repos, `280` worktrees, `30` stashes, `44` loose plan files).
  - Pendragon `tcg` repo: exit `0`, `15416` ms (< 60s target), `211` worktrees, `24` stashes (counted once), `433` branches, `default_behind_origin: 81`, `21` loose plan files.
  - Broken `.git` resilience: exit `2` on both Windows (Colt-Shine integration/CLI tests) and Linux (Pendragon `/tmp/rt-broken-check`: `repo_count: 2`, `error_count: 1`, healthy repo probed cleanly).
  - Tauri SSH pull command (`pull_ssh_snapshot`) and frontend `isSnapshot` / `repoStateToRepoRow` runtime guards validated against live Pendragon JSON output, and full `pnpm run build` + `cargo test --workspace --all-targets` + `cargo clippy --workspace --all-targets -- -D warnings` pass.

### Phase 2: Core (Complete)
- Pinned personal Cloudflare account in `worker/wrangler.toml`, created D1 database `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), applied `0001_initial.sql`, uploaded `MACHINE_TOKENS_JSON` and `MCP_TOKEN_HASH` secrets, and deployed Worker to `https://repotracker.repotracker-worker.workers.dev` (cron `*/30 * * * *`; `GITHUB_TOKEN` left unset until a fine-grained read-only PAT is added).
- Implemented ingest API, read API, cron (PR sync, attention rules, retention), read-only `/mcp` endpoint, `repotracker scan --push`, outbox flush, OS keychain / `token.env` token storage, and Tauri Worker Read API + SQLite `remote_cache` offline fallback.
- **Verified acceptance checks (Dec 17-18, 2026)**:
  - Colt-Shine (`repotracker 1.7.0`, Windows Credential Manager `token_source=keychain`): initial push `39` repos (`16` dirty, `43` worktrees, `17` stashes, `8` plan files, `0` errors, `48` attention items); `RepoTrackerScan` scheduled task installed as `COLT-SHINE\B_StL` (`Interactive`, `Limited`, every `PT30M`).
  - Pendragon (`repotracker 1.7.0`, `~/.config/repotracker/token.env` mode `0600`): initial push `28` repos (`10` dirty, `281` worktrees including `tcg` at `212` entries, `30` stashes, `44` plan files, `0` errors, `57` attention items); `repotracker-scan.timer` active every 30 minutes and manual `repotracker-scan.service` run pushed cleanly in `3.830s` wall clock (`15.700s` CPU, `113.2M` peak memory).
  - Deduplication & idempotency: `push_outbox` unit test (`outbox_retains_on_mid_push_failure_and_deduplicates_on_retry`) and live remote D1 replay against `repotracker` (`repo_snap_cnt: 1`, `snap_cnt: 1`) passed with zero duplicate rows.
  - Wellforce MCP Hub: registered `https://repotracker.repotracker-worker.workers.dev/mcp` as private custom server `custom:repotracker` (`Bearer`, `Full access` because Worker enforces read-only server side while `compare_machines` does not start with a hub read verb); verified Claude answers `list_machines` (`Colt-Shine` and `Pendragon`, both `stale: no`) and `list_attention` through the hub.

### Phase 3: Polish (Complete)
- Added Radar tab (`RadarView`), `All` cross-machine Compare view (`CompareView`), `get_history` inline SVG chart (`RepoHistoryChart`), three workflow skills in `skills/` (`repo-radar`, `repo-cleanup-plan`, `cross-machine-check`), per-repo `redact_subjects` toggle + CLI support (`redacted_repos`), MCP `1.8.0` `readOnlyHint` annotations + searchable descriptions, Settings vertical scrolling, `gh auth status` username parsing fix, and signed Tauri v2 in-place updater (`Check for Updates` / `Update Now`).
- **Scope decision**: Pendragon stays headless CLI + systemd user timer (`~/.local/bin/repotracker`), while the desktop GUI and Windows NSIS auto-updater stay on Colt-Shine (revisit Linux `.deb`/AppImage only if a desktop session is used there later).
- **Verified acceptance checks (Dec 18, 2026)**:
  - Rust workspace tests (`14` passed, including `per_repo_redaction_strips_subjects_only_for_listed_repos` and `github::tests`) and Clippy (`0` warnings).
  - Worker Vitest (`12` passed, including redacted repo E2E confirming absent commit/stash subjects in D1 and MCP responses), root Vitest (`24` passed, including `compare.test.ts` and `updater-format.test.ts`), Biome, `tsc`, and Vite build passed.
  - Live Worker `1.8.0` deployed cleanly (`serverInfo.version: "1.8.0"`, all 10 tools `readOnlyHint: true`), signed release pipeline updated (`TAURI_SIGNING_PRIVATE_KEY`, matching crate/NPM versions, NSIS updater artifacts).

### Phase 4: Ship (Complete)
- **Phase 4A local deliverables (Dec 18, 2026)**:
  - Fixed Windows `.gitignore` (`Icon?` removed so all 16 `src-tauri/icons/` files are tracked for CI NSIS builds after `v1.8.0` run `50330737811` failed on missing `icon.ico`) and deleted stale `%APPDATA%\RepoTracker\mcp-token.txt`.
  - Added pure-Rust `sha256_hex` + `repotracker token hash` (`TokenAction::Hash`) with FIPS 180-4 test vectors, plus dry-run-by-default `scripts/rotate-token.ps1` supporting zero-downtime `[old, new]` overlap rotation for `colt-shine`, `pendragon`, and `mcp`.
  - Chunked `worker/src/retention.ts` D1 deletes in 25-snapshot (50-statement) batches and added a 3-step token rotation cutoff test to `worker/test/ingest.test.ts`; live D1 check showed `latest_rows = 67`, `attention_rows = 116`, DB size ~12.96 MB.
  - Added `StepWorker.tsx` (`Worker Sync`) to `WizardShell.tsx` (5 steps), fixed `StepDone.tsx` `useEffect` deps, wired `refreshWorkerMeta()` in `src/App.tsx`, rewrote `README.md`, bumped versions to `1.8.1` / `1.8.1.0`, and updated `CHANGELOG.md`.
- **Phase 4B verified outcomes (Dec 18, 2026)**:
  - **Signed CI Release (`v1.8.1`)**: Pushed commit `76e0d98` to `main`; GitHub Actions run `50334134172` succeeded in 9m0s and published `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.8.1` with `RepoTracker_1.8.1_x64-setup.exe`, `RepoTracker_1.8.1_x64-setup.exe.sig`, and signed `latest.json` (`version: "1.8.1"` for `windows-x86_64` and `windows-x86_64-nsis`).
  - **Cloudflare Worker `1.8.1`**: Verified `wrangler whoami` on personal account `4d6f253ea9728a32ddb670e8289f7e2b` (`rememberdafuture@gmail.com`) and deployed version `2cfeccf6-44e4-41a1-9653-81581cd2c445` (`/health` ok).
  - **CLI `1.8.1` & live push parity**: Rebuilt and installed `repotracker 1.8.1` on Colt-Shine and Pendragon (`~/.local/bin/repotracker`); `GET /v1/machines` verified both `colt-shine` (`39` repos, `app_version: "1.8.1"`, `stale: false`) and `pendragon` (`28` repos, `app_version: "1.8.1"`, `stale: false`).
  - **Live zero-downtime token rotation (`colt-shine`)**: Executed `scripts/rotate-token.ps1 -Target colt-shine -Apply` (`9317a488ff29...` -> `6faa415ff0b0...`), verified the captured old bearer token moved from HTTP `200` to `401`, flushed the queued snapshot cleanly via `outbox flush`, and passed a fresh `repotracker scan --push` alongside `repotracker-scan.service` on Pendragon.
  - **Published LL-G lessons (`BoardPandas/LL-G`)**:
    - `https://github.com/BoardPandas/LL-G/blob/main/kb/git/gitignore-icon-glob-windows-icons-dir.md`
    - `https://github.com/BoardPandas/LL-G/blob/main/kb/git/for-each-ref-nul-delimiter-00-not-x00.md`
    - `https://github.com/BoardPandas/LL-G/blob/main/kb/tauri/tauri-v2-crate-vs-npm-minor-parity.md`
- **Done when (Verified)**:
  - Fresh install on each machine reaches the Worker using only the setup wizard (`StepWorker` in 5-step onboarding).
  - Rotating a machine token immediately rejects the old token (`401` verified live and via automated Worker test).

---

## Lessons Learned / Gotchas

1. **Pendragon uses `fish` as its default shell**: Complex POSIX shell expressions sent directly as `ssh pendragon "..."` fail with fish syntax errors (e.g., `if [ ... ]; fi`). Invoke `sh -s` or `bash -lc` cleanly, or pass simple single commands like `repotracker scan --json`.
2. **Worktrees live outside the scan root**: On Pendragon, `tcg` has 211 worktrees, many under `/home/brandon/.cache/tcg-prompt-main-verify-*`. Discovery must never rely on walking worktree directories, and probes must run `git worktree list --porcelain` on the parent repo and `git stash list` only once per repo.
3. **Biome 2.4.9 config schema drift**: Repo had a Biome 1.9.0 config (`organizeImports`, `files.ignore`) while `@biomejs/biome` 2.4.9 is installed, causing `biome check` to reject config deserialization until migrated.
4. **Blocking I/O on Tokio starves Tauri/async scans**: Directory walks and `symlink_metadata` loops must run in `tokio::task::spawn_blocking` or via `tokio::fs` (LL-G: `blocking-io-on-tokio.md`).
5. **Windows GUI subsystem console flash**: Every child process spawned by the Tauri app (`git`, `gh`, `ssh`) must use `CREATE_NO_WINDOW` (`0x0800_0000`) via `hidden_command` (LL-G: `gui-subsystem-console-child-window.md`).
6. **Raw NUL bytes in source literals**: Git treats source files containing literal `0x00` bytes as binary. Always express NUL delimiters as `\0`, `\u0000`, `b'\0'`, or `%x00` (LL-G: `raw-nul-in-string-literal-makes-git-treat-source-as-binary.md`).
7. **TanStack Table reference loops**: Never pass inline `?? []` fallbacks into `useReactTable` data/columns; hoist module-level empty array constants (LL-G: `query-loading-gap-empty-array-identity-render-loop.md`).
8. **`%(ahead-behind:...)` requires Git 2.41+**: Always detect `git --version` once per scan and provide a `git rev-list --left-right --count` fallback path.
9. **OneDrive placeholders and `safe.directory`**: Exclude `OneDrive` by default (broken `.git` cloud placeholders), do not follow symlinks/junctions, and never pass `-c safe.directory=*` unless explicitly requested.
10. **`git for-each-ref` uses `%00`, not `%x00`, for NUL delimiters**: `git log` and `git stash list` (`pretty` formats) expand `%x00` to a NUL byte, while `git for-each-ref` (`ref-filter`) prints `%x00` literally and requires `%00` to emit NUL bytes.
11. **`git status --untracked-files=normal` hides files inside brand-new untracked folders**: When `tasks/` or `plans/` has only untracked files, `--untracked-files=normal` emits `? tasks/` instead of `? tasks/idea.md`. Primary repo status probes must pass `--untracked-files=all` so loose plan files are enumerated accurately.
12. **Phase 2 platform and D1 details**: D1 binds JS numbers as REAL (cast integer counts explicitly); pin `account_id` AND pass `CLOUDFLARE_ACCOUNT_ID` for `wrangler d1 migrations`; coerce `null`/`"null"` MCP inputs; never return raw D1 errors; stay on `workers.dev` or configure `allowedHostnames` and keep "Block AI bots" off for `/mcp`.
13. **PowerShell scalar unwrapping in `Where-Object` pipelines**: Filtering an array to a single element (`@(...) | Where-Object { ... }`) unwraps to a plain `string`, making `$candidates[0]` index the first character (`'C'`) instead of the path string. Wrap pipelines as `@(@(...) | Where-Object { ... })`.
14. **Newly provisioned `*.workers.dev` subdomain TLS propagation**: After Wrangler auto-registers a new `workers.dev` subdomain, HTTP `/health` returns `200 OK` immediately while edge HTTPS returns TLS `handshake_failure` for ~20 to 60 seconds until Cloudflare finishes issuing the edge certificate.
15. **`reqwest 0.13` feature flags (`default-features = false`)**: Enabling only `rustls` and `json` omits `.query(...)` (encode query strings manually or add the `query` feature), and `webpki-root-certs` must be registered via `ClientBuilder::tls_certs_only(...)`.
16. **MCP SDK v2.6.0 transport routing**: Route 2025-era clients detected by `isLegacyRequest(req)` through `WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`, and `2026-07-28` clients through `createMcpHandler(..., { legacy: "reject", maxSubscriptions: 0 })`.
17. **Tauri v2 crate vs NPM version parity**: `tauri build` aborts CI when `@tauri-apps/*` npm minor versions trail `Cargo.lock` crate minors (`tauri` / `tauri-plugin-*`); align `package.json` specs and `tauri.conf.json` `version` whenever updating Tauri dependencies.
18. **`gh auth status` `(keyring)` suffix & Settings scroll containers**: `gh auth status` prints `account <user> (keyring)`, so parsing the token after `account` avoids showing `(keyring)` as the username. Inside flex `overflow-hidden` shells, give scrollable panels `h-full overflow-y-auto` so long settings lists do not clip.
19. **`.gitignore` `Icon?` on Windows matches `src-tauri/icons/`**: On case-insensitive Windows filesystems, macOS template patterns like `Icon?` match `icons` (5 chars = `icon` + `?`) and silently hide `src-tauri/icons/` from `git status` and `git add`, breaking Linux/Windows CI `tauri-build`. Always verify trackable icon bundles with `git check-ignore -v`.
20. **Chunk D1 `db.batch()` cleanup statements**: Worker retention deletes multiple snapshots (`repo_snapshots` + `snapshots`); batch deletes in bounded chunks (25 snapshots / 50 prepared statements) to stay well clear of D1 statement-per-batch ceilings.
21. **Worker secret edge propagation lag vs durable outbox**: Immediately after `wrangler secret put MACHINE_TOKENS_JSON` cutover, different Cloudflare edge isolates can briefly reject the rotated token (`401`) for several seconds until secret propagation finishes; queueing scans to the local outbox first preserves the snapshot cleanly for `repotracker outbox flush`.
