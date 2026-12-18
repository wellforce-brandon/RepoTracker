# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.12.1 Live in Production; v1.13.0 Milestone 1 & 2 Complete & Verified Locally at Checkpoint 2)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`2eed488`, uncommitted working tree holds all verified `v1.13.0` Milestone 1 & 2 changes ready to ship)

---

## 1. Current Deployed Baseline (Live Production at `v1.12.1`)

- **Desktop App Release:** Signed NSIS release **`v1.12.1`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.12.1` (commit `447c225`, CI run `50387047435`, assets `RepoTracker_1.12.1_x64-setup.exe`, `.sig`, `latest.json`).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.12.1`**, Version ID `0eba2f97-cad4-4fdc-81fd-b66480136e96`, `/health` ok, live `GET /v1/handoff` verified on `tcg` with `handoff_dir: tasks/handoffs` and `## Handoff Tracking & Designated Folder`)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied (no migration needed for `1.12.1`).
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, **20 tools** including `review_pull_safety` and `generate_repo_handoff` with optional `handoff_dir`).
- **Connected CLIs (Both Verified Online at `1.12.1`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.12.1`), `39` repos (`dirty=15`, snapshot `6fef292a-e719-4da6-81a1-0b4bba308d6c`).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.12.1`), `28` repos (`dirty=10`, snapshot `d6d4667c-79c5-4c7a-9ee6-7c221128dd88`, built offline via `git archive` + `scp` + `cargo build --release --offline`).

---

## 2. Active Product Principles & Guardrails

1. **Designated Handoff Folder (`tasks/handoffs/`):** Every AI resolution handoff tells the AI to create the designated folder if missing, consult `CLAUDE.md`/`AGENTS.md`, and save its reconciliation record to `<handoff_dir>/<date>-<slug>-resolution.md`. All runtimes strictly validate `handoff_dir` as a safe relative path (rejecting `..`, `.`, drive letters, control characters, and `.git`).
2. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean; Tabler Icons only; zero em dashes or double hyphens in prose/templates.

---

## 3. Recently Completed: `v1.12.1` Designated Handoff Folder & Save Button (Shipped & Verified)

### Key Shipped Components (`447c225`)
- **Rust Core, CLI, & Tauri IPC:**
  - `crates/repotracker-core/src/handoff_fs.rs` (`128` lines), `handoff.rs` (`449` lines), `config.rs`, `lib.rs`
  - `crates/repotracker-core/tests/handoff_integration.rs` (`3` tests) & `scanner_integration.rs`
  - `crates/repotracker-cli/src/main.rs` & `pull_commands.rs` (`--handoff-dir`, `--write`)
  - `src-tauri/src/commands/pull_safety.rs` (`save_repo_handoff_file_cmd`) & `src-tauri/src/lib.rs`
- **Worker & MCP Tool #20:** `worker/src/handoff.ts` (`434` lines), `mcp_tools.ts`, `test/mcp.test.ts`
- **Desktop UI & Settings:** `src/lib/repo-handoff.ts` (`327` lines) & `repo-handoff.test.ts` (`4` tests), `src/types/pull-safety.ts`, `src/lib/tauri.ts`, `src/hooks/useConfig.ts`, `src/hooks/useHandoffDir.ts` (`25` lines), `src/components/settings/GeneralSettings.tsx` (`178` lines), `src/components/dashboard/PullHandoffBar.tsx` (`166` lines)
- **Version Bump (`1.12.1` / `1.12.1.0`) & Docs:** `Cargo.toml`, `Cargo.lock`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, `worker/test/mcp.test.ts`, `skills/review-pull-safety.md`, `CHANGELOG.md`, `README.md`, `tasks/ai-handoff-template.md`

### Ship Verification Summary
- **Worker:** Deployed `0eba2f97-cad4-4fdc-81fd-b66480136e96` on personal account `4d6f253ea9728a32ddb670e8289f7e2b`; `/health` returned `{"ok":true,"service":"repotracker-worker"}`.
- **Desktop Release:** CI run `50387047435` succeeded; `v1.12.1` published with `RepoTracker_1.12.1_x64-setup.exe`, `.sig`, and `latest.json`.
- **Live CLI & Worker Check:** Both `colt-shine` (`39` repos, `dirty=15`) and `pendragon` (`28` repos, `dirty=10`) online at `app=1.12.1`; live `GET /v1/handoff?repo_key=github.com/boardpandas/tcg&machine=pendragon` returned `count: 1`, `handoff_dir: tasks/handoffs`, and `## Handoff Tracking & Designated Folder` targeting `tasks/handoffs/2026-12-18-tcg-resolution.md`.
- **Local Pre-Ship Gates:** Rust `28` tests / `0` clippy warnings; Worker `typecheck`, `17` tests, dry-run bundle ok; Frontend Biome clean, `tsc --noEmit`, `46` tests, Vite build ok.

### Active Work: `v1.13.0` Cross-Machine Remote Actions (Paused at Milestone 2 Checkpoint 2)
Plan: [remote-machine-actions.md](file:///C:/Github/RepoTracker/tasks/remote-machine-actions.md).

- **Uncommitted Changes Ready to Ship (at HEAD `2eed488`, bumped to `1.13.0` / `1.13.0.0`):**
  - Worker & D1: `worker/migrations/0003_remote_jobs.sql`, `worker/src/jobs_types.ts` (`217` lines), `worker/src/jobs.ts` (`456` lines), `worker/src/jobs_routes.ts` (`168` lines), `worker/src/mcp_job_tools.ts` (`165` lines; 4 new MCP tools bringing total to **24**), `app.ts`, `read_api.ts`, `mcp_queries_overview.ts`, `enrollment.ts`, `cron.ts`, `mcp_tools.ts`, `worker/test/jobs.test.ts`, `worker/test/mcp.test.ts`.
  - Rust Core & CLI: `worker_jobs.rs` (`295` lines), `job_executor.rs` (`215` lines), `config.rs` (`allow_remote_actions: false`), `worker_client.rs`, `agent_commands.rs` (`273` lines), `main.rs`, `commands.rs`, `admin_commands.rs`, `remote_jobs_integration.rs`, `scanner_integration.rs`.
  - Tauri Backend & Frontend UI: `src-tauri/src/commands/worker.rs`, `src-tauri/src/commands/worker_jobs.rs`, `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs`, `src/types/worker.ts`, `src/types/remote-jobs.ts` + tests, `src/lib/tauri.ts`, `src/lib/tauri-jobs.ts`, `src/hooks/useRemoteJobs.ts`, `RemotePullJobsBanner.tsx`, `RemotePullQueueAction.tsx`, `PullReviewFilters.tsx` (`103` lines), `PullReviewView.tsx` (`290` lines), `PullReviewRow.tsx`, `PullReviewBatchBar.tsx`, `PullSafetyPanel.tsx`, `RepoDetailDrawer.tsx`, `DashboardShell.tsx` (`295` lines), `PairingCodesSection.tsx`, `MachineCard.tsx`, `MachinesView.tsx` (`269` lines), `MachineTokenSection.tsx`, `WorkerSettings.tsx` (`282` lines), `src/App.tsx`.
  - Versions & Docs: `Cargo.toml`, `Cargo.lock` (workspace crates only), `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `CHANGELOG.md`, `README.md`, `skills/review-pull-safety.md`.
- **Verified Local Gates at Checkpoint 2:**
  - **Worker:** `tsc --noEmit` clean, `vitest run` (`5` files, `21` tests), Wrangler dry-run bundle ok (`1501.03 KiB / gzip 268.39 KiB`).
  - **Rust:** `cargo check --offline -p repotracker-cli` passed (`Cargo.lock` updated internal workspace crates only), `cargo test --workspace --all-targets` passed (`29` tests, `0` failed), `cargo clippy --workspace --all-targets -- -D warnings` passed (`0` warnings).
  - **Frontend:** Biome `--error-on-warnings` clean on all 33 touched files, `tsc --noEmit` exit `0`, Vitest (`15` files, `52` tests), `tsc -b && vite build` succeeded.
- **Next Milestone (Milestone 3 Ship, Pending Brandon's Approval):**
  1. Verify personal Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`), apply remote D1 migration `0003_remote_jobs.sql`, deploy Worker `1.13.0`, check `/health`.
  2. Commit and push `v1.13.0` to `origin/main` (triggers `.github/workflows/release.yml` signed Windows NSIS release `v1.13.0`).
  3. Rebuild and install `repotracker 1.13.0` on Colt-Shine and Pendragon (offline `git archive` + `scp` build on Pendragon if `github.com:443` stays unreachable).
  4. Enable `allow_remote_actions=true` on Pendragon and install/start systemd user unit `repotracker-agent.service` running `~/.local/bin/repotracker agent run --interval-secs 30`.
  5. Verify live `machines list` shows `pendragon` `agent=ready` and run an end-to-end remote `rescan` and `pull_safe` check.
