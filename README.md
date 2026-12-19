# RepoTracker

Cross-machine Git repository monitor, pull-safety reviewer, and plan tracker. Includes a Tauri 2 desktop dashboard (local-only or cloud-synced), a headless Rust CLI (`repotracker`) for Windows/Linux/macOS, and an optional self-hosted Cloudflare Worker + D1 backend with a Streamable HTTP MCP server (`/mcp`).

## Architecture

```text
Your Desktop (Windows / macOS / Linux)       Cloudflare (Optional Free Tier)
  - Tauri 2 desktop dashboard                  - Worker ingest + read API (/v1/*)
  - repotracker CLI (Task Scheduler)    --->   - D1 database (`repotracker`)
                                               - 30m cron (GitHub PRs, attention, retention)
Additional Hosts (Linux / Laptops)             - Streamable HTTP MCP (/mcp)
  - repotracker CLI (systemd / agent)   --->      ^
                                                  |
AI Coding Agents (Claude / T3 / Cursor) <---------+
```

> **Local-only works out of the box.** You only need the Cloudflare Worker if you want multi-machine comparison, remote jobs, or remote MCP tools.

## Features

- **Guided First-Run Setup Wizard**: Checks Git, GitHub CLI (`gh`), and optional T3 Code availability; lets you choose **Single Machine (Local Only)** or **Multi-Machine Sync**; selects scan folders and exclusions; and walks you through pairing or deploying a Worker. Re-runnable anytime from **Settings -> General**.
- **Cross-Machine Visibility**: Switch between `This Machine`, any paired remote machine, or `Compare Diffs` to spot branch drift, ahead/behind counts, worktrees, stashes, dirty trees, and loose plan files across hosts.
- **Self-Service Machine Pairing**: Generate short-lived `RT-XXXX-XXXX-XXXX` pairing codes from **Machines -> Add Machine**, CLI (`repotracker machines pair-code`), or MCP without manually editing Worker secrets.
- **Attention Radar**: Surfaces unpushed commits, dirty default branches, old stashes, idle or prunable worktrees, far-behind default branches, loose plan files, waiting PRs, and stale machines.
- **Pull Safety Review & Safe Fast-Forward**: Classifies behind or out-of-sync repos before pulling (showing local dirty/untracked files, incoming files/commits, path collisions, and simulated in-memory `git merge-tree` conflicts) with confirmation-guarded local batch fast-forward, drawer safe stash/pull actions, CLI `repotracker review-pull` / `repotracker pull-safe`, and MCP inspection.
- **Plan Tracking & Repo Prep**: Indexes Markdown plans and phases across repos, tracks topic tags and overlap candidates, and provides a Repo Prep workflow for standardizing `AGENTS.md` / plan conventions.
- **Per-Repo & Global Privacy Redaction**: Toggle `redact_subjects` globally or per `repo_key` so commit and stash subjects are stripped before snapshots leave the machine.
- **AI Handoff & Optional T3 Code Launcher**: Generate deterministic Markdown resolution briefs to copy to clipboard or launch directly into T3 Code (auto-detected if installed).
- **Remote MCP Server (`/mcp`)**: Exposes read and write tools backed by D1-managed scoped MCP tokens (`read` vs `write`), paired with reusable workflow guides under `skills/`.
- **Cross-Machine Remote Job Queue**: Queue allowlisted `pull_safe` (strict `--ff-only` with live re-verification), `rescan`, `self_update`, and `launch_t3_handoff` jobs for opt-in machines (`allow_remote_actions`).

## Quick Start

### Option A: Desktop App (Single Machine, Local Only)

1. Download and run the latest Windows installer (`RepoTracker_*_x64-setup.exe`) from [GitHub Releases](https://github.com/wellforce-brandon/RepoTracker/releases).
2. Follow the first-run Setup Wizard:
   - Choose **Single Machine** mode.
   - Add the folder(s) containing your local Git repositories.
   - Optionally connect the [GitHub CLI (`gh`)](https://cli.github.com/) to track uncloned GitHub repositories and auto-detect your personal GitHub username.
3. Done! RepoTracker scans locally and opens the dashboard.

### Option B: Multi-Machine Sync & MCP (Self-Hosted Cloudflare Worker)

1. Install the desktop app on your primary computer (or download a prebuilt `repotracker` CLI binary from GitHub Releases for Linux/macOS/Windows).
2. Deploy your own free Cloudflare Worker + D1 database in one command:
   ```bash
   npx wrangler login
   pnpm --dir worker install
   pnpm --dir worker run setup -- --apply
   ```
3. Paste the printed Worker URL and one-time pairing code (`RT-XXXX-XXXX-XXXX`) into the desktop Setup Wizard (**Multi-Machine Sync -> Pair with Code**) or run `repotracker pair <url> <code>`. The first machine paired automatically becomes `admin`.

See [docs/self-hosting.md](docs/self-hosting.md) for full Worker, GitHub App PR sync, MCP client, scheduled scan, and self-publishing instructions.

## CLI Reference

```bash
repotracker pair https://<your-worker>.workers.dev RT-XXXX-XXXX-XXXX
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
repotracker jobs list --machine home-laptop
repotracker jobs trigger --machine home-laptop --action pull-safe
repotracker pins list
repotracker pins add github.com/owner/repo
repotracker handoff --repo /path/to/repo --write
repotracker outbox list
repotracker outbox flush
repotracker config show
repotracker config set --server-url https://<your-worker>.workers.dev --machine my-desktop --display-name "My Desktop"
repotracker config add-redact-repo github.com/owner/repo
repotracker token status
repotracker token hash
repotracker schema
```

- **Exit codes**: `0` ok, `2` partial (per-repo errors recorded inside the JSON snapshot), `1` fatal.
- **Bearer token resolution**: reads `REPOTRACKER_TOKEN` from the environment first, then OS keychain on Windows (`repotracker token set` reads from stdin) or `~/.config/repotracker/credentials` (mode `0600`) on Linux/macOS. Tokens are never stored in `config.json`.
- **Config & outbox paths**: `%APPDATA%\RepoTracker\` on Windows; `~/.config/repotracker/` and `~/.local/share/repotracker/outbox/` on Linux/macOS.

## Development

### Desktop & Rust Workspace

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

### Cloudflare Worker

```bash
pnpm --dir worker install
pnpm --dir worker run typecheck
pnpm --dir worker test
pnpm --dir worker run check-bundle
```

## Repository Layout

- `crates/repotracker-core/`: Shared Rust library (repo discovery, Git probes, Serde snapshot model, pull safety, plan parsing, outbox, Worker client, token utilities).
- `crates/repotracker-cli/`: Headless `repotracker` CLI binary.
- `src/`: React + TypeScript + Tailwind desktop frontend (Setup Wizard, Dashboard, Pull Review, Plans, Radar, Machines, Compare, Settings, Updater).
- `src-tauri/`: Tauri 2 Rust backend, SQLite migrations, capability permissions, and app icons.
- `worker/`: Cloudflare Worker (`Hono` + `Zod` + `@modelcontextprotocol/server`), D1 SQL migrations, attention engine, GitHub PR sync, retention cron, and Vitest suite.
- `schema/snapshot.schema.json`: Shared contract between Rust snapshots and Worker validation.
- `scripts/`: Worker bootstrap (`setup-worker.mjs`), Windows Task Scheduler installer (`install-windows-task.ps1`), Linux systemd units (`scripts/systemd/`), and static token rotation helper (`rotate-token.ps1`).
- `docs/`: Self-hosting guide (`self-hosting.md`) and agent review runbook (`agent-review.md`).
- `skills/`: Reusable MCP workflow skills for AI coding agents.

## License

MIT. See [LICENSE](LICENSE).
