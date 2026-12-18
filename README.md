# RepoTracker

Cross-machine Git repository monitor built for Windows (`Colt-Shine`) and headless Linux (`Pendragon`), backed by a personal Cloudflare Worker, D1 database, Streamable HTTP MCP server (`/mcp`), and a Tauri 2 desktop dashboard.

## Architecture

```text
Colt-Shine (Windows)                  Cloudflare (Personal Free Plan)
  - Tauri 2 desktop app                 - Worker ingest + read API (/v1/*)
  - repotracker CLI (Task Scheduler) -> - D1 database (`repotracker`)
                                        - 30m cron (GitHub PRs, attention, retention)
Pendragon (Linux)                       - Streamable HTTP MCP (/mcp)
  - repotracker CLI (systemd timer/agent) ->  ^
                                              |
Wellforce MCP Hub / Claude <------------------+
```

## Features

- **Cross-machine visibility**: Machine switcher (`This Machine`, remote machines, `All`) comparing branch drift, ahead/behind counts, worktrees, stashes, dirty trees, and loose plan files across hosts, plus a dedicated **Machines** tab (`MachinesView`) showing host health, git/app versions, auth status, and one-time machine enrollment.
- **Self-service machine pairing**: Generate short-lived `RT-XXXX-XXXX-XXXX` pairing codes from **Machines -> Add Machine**, CLI (`repotracker machines pair-code`), or Claude via MCP, and enroll new Windows or Linux hosts automatically without editing Worker secrets manually.
- **Attention Radar**: Highlights unpushed commits, dirty default branches, old stashes, idle or prunable worktrees, far-behind default branches, loose `tasks/*.md` / `plans/**/*.md` files, waiting PRs, and stale machines.
- **Pull Safety Review, Batch View, & Safe Local Pull**: Classifies behind or out-of-sync repositories before pulling (showing local dirty/untracked files, incoming files/commits, exact path collisions, and simulated in-memory `git merge-tree` conflicts), offers a dedicated **Pull Review** tab grouped by verdict with confirmation-guarded local **Fast-Forward Safe Repos** batch execution (`pull_safety:batch_progress`), drawer **Fast-Forward** and **Safety Stash & Fast-Forward** actions, CLI `repotracker review-pull` / `repotracker pull-safe`, and MCP inspection.
- **Per-repo & global redaction**: Toggle `redact_subjects` globally or per `repo_key` so commit and stash subjects are stripped before snapshots leave the machine.
- **AI Handoff Template & One-Click T3 Code Launcher**: **`Run in T3 Code`** and **`AI handoff to resolve`** buttons in the Repo Drawer and **Pull Review** view launch a deterministic Markdown resolution brief straight into T3 Code on Colt-Shine (instant local launch) or Pendragon (via the `launch_t3_handoff` remote job action) or copy it to the clipboard.
- **Remote MCP with full parity (`/mcp`)**: Exposes 33 tools (19 read-only queries including `list_machines`, `get_overview`, `list_attention`, `list_changes`, `list_repos`, `get_repo`, `list_worktrees`, `list_stashes`, `list_plans`, `list_snoozes`, `compare_machines`, `list_prs`, `get_history`, `list_pairing_codes`, `get_attention_config`, `review_pull_safety`, `generate_repo_handoff`, `list_remote_jobs`, and `list_pinned_repos`; plus 14 management/action tools including `request_remote_pull_safe`, `request_remote_rescan`, `request_remote_t3_handoff`, `cancel_remote_job`, `pin_repo`, `unpin_repo`, `snooze_attention`, `unsnooze_attention`, `create_pairing_code`, `revoke_pairing_code`, `update_machine`, `revoke_machine_tokens`, `remove_machine`, and `update_attention_config`), paired with workflow skills under `skills/`. Supports D1-managed `read` vs `write` scoped MCP tokens, and all repo, radar, pull-safety, and `request_remote_pull_safe` tools accept `pinned_only: true`.
- **Cross-machine remote job queue**: Queue allowlisted `pull_safe` (strict `--ff-only` with live re-verification), `rescan`, and `launch_t3_handoff` jobs across paired machines from **Pull Review**, the Repo Drawer, **Machines**, CLI (`repotracker jobs`), or MCP. Target machines opt in with `allow_remote_actions` and poll every 30s (`repotracker agent run` or the desktop app background loop).
- **Fast launch & background animations**: Launches straight into the dashboard from SQLite cache when recently synced (`skip_sync_hours` default 3 hours) while showing live background activity bars (`ActivityBar`, header pill, progress bars).
- **Signed in-place updater**: Windows NSIS builds include signed update manifests (`latest.json`) checked from Settings (`Check for Updates` / `Update Now`).

## Repository Layout

- `crates/repotracker-core/`: Shared Rust library (repo discovery, Git probes, Serde snapshot model, outbox, Worker client, SHA-256 token utilities).
- `crates/repotracker-cli/`: Headless `repotracker` CLI binary (`scan`, `agent`, `jobs`, `pins`, `review-pull`, `pull-safe`, `handoff`, `t3`, `plans`, `cleanup`, `outbox`, `config`, `token`, `pair`, `machines`, `schema`).
- `src/`: React + TypeScript + Tailwind desktop frontend (5-step first-run wizard including Worker Sync pairing, Dashboard, Pull Review batch queue, Radar, Machines, Compare, Repo detail + Pull Safety panel + history chart, Settings, Updater).
- `src-tauri/`: Tauri 2 Rust backend, SQLite migrations, capability permissions, and application icons.
- `worker/`: Cloudflare Worker (`Hono` + `Zod` + `@modelcontextprotocol/server`), D1 SQL migrations, attention engine, GitHub PR sync, retention cron, and Vitest suite.
- `schema/snapshot.schema.json`: Shared contract between Rust snapshots and Worker validation.
- `scripts/rotate-token.ps1`: Dry-run-by-default zero-downtime bearer token rotation helper.
- `skills/`: Markdown guides (`repo-radar`, `repo-cleanup-plan`, `cross-machine-check`, `manage-machines`, `review-pull-safety`).
- `tasks/`: Phase-based architecture and ship plans (`HANDOFF.md`, `machines-pairing-and-mcp-parity.md`, `pull-safety-review.md`) plus accumulated lessons learned.

## Quick Start & Development

### Desktop & Frontend (Colt-Shine)

```powershell
pnpm install
pnpm test
pnpm run build
cargo test --workspace --all-targets
cargo clippy --workspace --all-targets -- -D warnings
```

Run the Tauri desktop app locally:

```powershell
pnpm tauri dev
```

On first launch, the 5-step setup wizard walks through scan directories, GitHub CLI detection, and optional Cloudflare Worker sync (**Pair with Code** redeems a one-time `RT-XXXX-XXXX-XXXX` code into your OS keychain, or use **Manual Token** / **Skip (Local only)**).

### CLI Usage

```bash
repotracker pair https://repotracker.repotracker-worker.workers.dev RT-XXXX-XXXX-XXXX
repotracker machines list
repotracker machines pair-code --machine home-laptop --display-name "Home Laptop"
repotracker machines revoke home-laptop
repotracker machines remove home-laptop
repotracker scan --json
repotracker scan --push
repotracker scan --repo /path/to/repo --fetch
repotracker review-pull --only-behind --fetch --json
repotracker pull-safe --fetch
repotracker pull-safe --apply
repotracker agent run --interval-secs 30
repotracker jobs list --machine pendragon
repotracker jobs trigger --machine pendragon --action pull-safe
repotracker pins list
repotracker pins add github.com/boardpandas/tcg
repotracker handoff --repo /path/to/repo --write
repotracker outbox list
repotracker outbox flush
repotracker config show
repotracker config set --server-url https://repotracker.repotracker-worker.workers.dev --machine colt-shine --display-name Colt-Shine
repotracker config add-redact-repo github.com/owner/repo
repotracker token status
repotracker token hash
repotracker schema
```

- Exit codes: `0` ok, `2` partial (per-repo errors recorded inside the JSON snapshot), `1` fatal.
- Bearer token resolution: reads `REPOTRACKER_TOKEN` from the environment first, then the OS keychain on Windows (`repotracker token set` reads from stdin). Never stored in `config.json`.
- Config and outbox directories: `%APPDATA%\RepoTracker\` on Windows; `~/.config/repotracker/` and `~/.local/share/repotracker/outbox/` on Linux.

### Worker Development

```bash
pnpm --dir worker run typecheck
pnpm --dir worker test
pnpm --dir worker run check-bundle
```

## Scheduled Sync

- **Colt-Shine (Windows)**: Task Scheduler (`RepoTrackerScan`) running as your Windows user account every 30 minutes (`repotracker.exe scan --push`). Avoid `SYSTEM` so Git `safe.directory` checks and user SSH keys match your local repos.
- **Pendragon (Linux)**: Headless CLI installed to `~/.local/bin/repotracker` with managed D1 token in `~/.config/repotracker/credentials` (auto-loaded, strictly enforced mode `0600`) and a systemd user timer (`repotracker-scan.timer`) firing every 30 minutes.

## Token Rotation

Machine bearer tokens are stored as SHA-256 digests in the Worker secret `MACHINE_TOKENS_JSON`, which accepts either a single hex hash or a `[old, new]` overlap array per `machine_id`.

Preview a rotation safely (dry run, makes no changes):

```powershell
.\scripts\rotate-token.ps1 -Target colt-shine
```

Apply a zero-downtime machine rotation (overlap secret, update machine store, cut over to the new hash only, verify `200`/`401`):

```powershell
.\scripts\rotate-token.ps1 -Target colt-shine -Apply
```

Targets: `colt-shine`, `pendragon`, or `mcp` (updates `MCP_TOKEN_HASH`). Before any live Cloudflare command, verify `npx wrangler whoami` inside `worker/` points strictly to your personal Cloudflare account (`account_id = "4d6f253ea9728a32ddb670e8289f7e2b"`). Raw tokens are never written to `config.json` or printed by `repotracker token hash`.

## Releases & Updates

Pushing a semver tag (`vX.Y.Z`) runs `.github/workflows/release.yml` to build Windows NSIS installers (`x64`) and signed `latest.json` update metadata using the repository's `TAURI_SIGNING_PRIVATE_KEY` secret. Installed Windows builds pick up new releases directly from Settings under **Updates**.
