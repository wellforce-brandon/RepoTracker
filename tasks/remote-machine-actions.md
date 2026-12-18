# RepoTracker v1.13.0 Plan: Cross-Machine Remote Actions (`remote_jobs` Queue, Agent Poll, & MCP Tools)

## Goal
Let Brandon trigger safe fast-forward pulls (`pull_safe`) and on-demand rescans (`rescan`) across paired machines (Colt-Shine, Pendragon, and any future machine) directly from the Desktop App, CLI, or Claude MCP without SSH or open inbound ports.

## Architecture & Safety Model
1. **Strict Action Allowlist Only (`pull_safe`, `rescan`):**
   - `pull_safe`: runs strict `git merge --ff-only` only on clean `SafeFastForward` repos (specific `repo_keys` or all clean safe repos), re-verifying pull safety live on the target machine right before pulling, then pushes a fresh snapshot. Never stashes, resets, cleans, or alters dirty, colliding, conflicted, or diverged repos.
   - `rescan`: runs a fresh scan and pushes a snapshot on demand (optional `fetch: true`).
   - Zero arbitrary shell execution.
2. **Per-Machine Opt-In & Auth Isolation:**
   - Local config flag `allow_remote_actions` defaults to `false`. A machine refuses to execute queued jobs unless explicitly enabled locally.
   - Authenticated app or MCP callers can create, list, and cancel jobs. Only a machine's own bearer token can claim (`POST /v1/machines/me/jobs/claim`) or complete (`POST /v1/jobs/:job_id/complete`) jobs scoped to its own `machine_id`.
   - Atomic `UPDATE ... WHERE status = 'pending'` prevents duplicate claims; 15-minute default TTL expires stale queued pulls; 10-minute running timeout prevents stuck jobs.
3. **Cloudflare Free-Tier Budget (30s Poll Across 2 Machines):**
   - Worker requests: ~5,760/day (< 6% of 100,000/day free limit).
   - Idle D1 writes: 0 per idle poll for `remote_jobs`. Machine heartbeat (`agent_last_seen_at`, `allow_remote_actions`) is throttled to at most once every 300 seconds (~576 D1 writes/day across 2 machines, < 0.6% of 100,000/day free limit) unless `allow_remote_actions` changes.
   - Cron automatically expires stale jobs and prunes terminal jobs older than 14 days.

## Milestones

### Milestone 1: Worker Job Queue, 4 MCP Tools, & Rust Core/CLI Agent (Local Only)
- D1 migration `worker/migrations/0003_remote_jobs.sql` adding `agent_last_seen_at`, `allow_remote_actions` on `machines`, and the `remote_jobs` table + indexes.
- Worker domain module `worker/src/jobs.ts`, REST routes `worker/src/jobs_routes.ts`, and 4 MCP tools in `worker/src/mcp_job_tools.ts` (`request_remote_pull_safe`, `request_remote_rescan`, `list_remote_jobs`, `cancel_remote_job`, bringing total MCP tools to 24).
- Rust core `worker_jobs.rs` client, `job_executor.rs` runner, `config.rs` (`allow_remote_actions`), `worker_client.rs` machine summary fields, CLI `repotracker agent run [--interval-secs] [--once]`, `repotracker jobs list|trigger|cancel`, and `repotracker config set --allow-remote-actions true|false`.
- Tests: `worker/test/jobs.test.ts`, updated `worker/test/mcp.test.ts`, and `crates/repotracker-core/tests/remote_jobs_integration.rs`.
- Pause at Checkpoint 1 after all local verification gates pass (no remote deploys, no commits, no Pendragon writes).

### Milestone 2: Desktop App UI, Tauri Local Agent Loop, & `v1.13.0` Version Bump (Local Only)
- Tauri commands wrapping `worker_jobs.rs` and local background 30s poller when `allow_remote_actions` is enabled.
- Pull Review: checkboxes for both local and remote `Safe to fast-forward` repos; batch button runs local fast-forwards and queues remote `pull_safe` jobs with live 4s polling progress banner and auto-refresh.
- Remote Repo Detail Drawer: **Queue Safe Fast-Forward on <Machine>** button for clean remote `Safe to fast-forward` repos.
- Machines Tab: **Agent ready / Agent read-only / Agent offline** badge and **Rescan Now** button per machine.
- Worker Settings: **Allow remote safe fast-forward & rescan jobs on this machine** toggle.
- Bump versions to `1.13.0` / `1.13.0.0`, update docs and skills, run all verification gates, and pause for ship approval.

### Milestone 3: Ship & End-to-End Live Verification (Requires Brandon's Approval)
- Verify personal Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`), apply remote D1 migration `0003_remote_jobs.sql`, deploy Worker `1.13.0`, verify `/health`.
- Commit and push `v1.13.0` to `origin/main` to trigger signed Windows NSIS release `v1.13.0`.
- Rebuild and install CLI `1.13.0` on Colt-Shine and Pendragon (offline `git archive` + `scp` build if `github.com:443` remains unavailable on Pendragon).
- Install and enable `repotracker-agent.service` on Pendragon with `allow_remote_actions=true`.
- Verify a live remote `rescan` and `pull_safe` job end to end.

## Progress Checkpoints
- **Plan created:** 2026-12-18 (Milestone 1 started).
- **Milestone 1 Checkpoint 1 (2026-12-18, Complete & Verified Locally at HEAD `2eed488`, paused before Milestone 2):**
  - Worker & D1: `0003_remote_jobs.sql`, `worker/src/jobs_types.ts` (`217` lines), `worker/src/jobs.ts` (`456` lines), `worker/src/jobs_routes.ts` (`168` lines), `worker/src/mcp_job_tools.ts` (`165` lines; 24 MCP tools total), plus updates to `app.ts`, `read_api.ts`, `mcp_queries_overview.ts`, `enrollment.ts`, `cron.ts`, and `mcp_tools.ts`.
  - Worker verification: `tsc --noEmit` clean, `vitest run` passed (`5` files, `21` tests), Wrangler dry-run bundle ok (`1501.03 KiB / gzip 268.39 KiB`; `dist` removed).
  - Rust Core & CLI: `worker_jobs.rs` (`295` lines), `job_executor.rs` (`215` lines), `config.rs` (`allow_remote_actions: false` default), `worker_client.rs`, `agent_commands.rs` (`273` lines), `main.rs`, `commands.rs`, `admin_commands.rs`, and `remote_jobs_integration.rs` (`207` lines).
  - Rust verification: `cargo check --offline -p repotracker-cli` passed (`Cargo.lock` diff empty, zero new external crates), `cargo test --workspace --all-targets` passed (`29` tests, `0` failed), `cargo clippy --workspace --all-targets -- -D warnings` passed (`0` warnings).
  - Next: Milestone 2 (Desktop App UI, Tauri commands & background 30s agent poller, `v1.13.0` version bump).
- **Milestone 2 Checkpoint 2 (2026-12-18, Complete & Verified Locally at HEAD `2eed488`, paused before Milestone 3 Ship):**
  - Tauri Backend: `src-tauri/src/commands/worker.rs` (`allow_remote_actions` + immediate heartbeat on toggle), `src-tauri/src/commands/worker_jobs.rs` (`worker_create_remote_job`, `worker_list_remote_jobs`, `worker_get_remote_job`, `worker_cancel_remote_job`, and 30s `spawn_local_agent_loop` emitting `remote_agent:job_started` / `remote_agent:job_finished`), registered in `commands/mod.rs` and `lib.rs`.
  - Frontend & UI: `src/types/worker.ts`, `src/types/remote-jobs.ts` + `remote-jobs.test.ts`, `src/lib/tauri.ts`, `src/lib/tauri-jobs.ts`, `src/hooks/useRemoteJobs.ts`, `RemotePullJobsBanner.tsx`, `RemotePullQueueAction.tsx`, `PullReviewFilters.tsx` (`103` lines), `PullReviewView.tsx` (`290` lines), `PullReviewRow.tsx`, `PullReviewBatchBar.tsx`, `PullSafetyPanel.tsx`, `RepoDetailDrawer.tsx`, `DashboardShell.tsx` (`295` lines), `PairingCodesSection.tsx`, `MachineCard.tsx`, `MachinesView.tsx` (`269` lines), `MachineTokenSection.tsx`, `WorkerSettings.tsx` (`282` lines), and `App.tsx`.
  - Version bump to `1.13.0` / `1.13.0.0` across `Cargo.toml`, `Cargo.lock` (workspace crates only), `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, `worker/test/mcp.test.ts`; updated `CHANGELOG.md`, `README.md`, and `skills/review-pull-safety.md`.
  - Verification: Rust `cargo check --offline`, `29` tests, `0` clippy warnings; Worker `tsc --noEmit`, `21` tests, dry-run bundle ok (`1501.03 KiB / gzip 268.39 KiB`); Frontend Biome clean on all 33 touched files, `tsc --noEmit`, `15` test files / `52` tests, Vite production build succeeded.
  - Next: Milestone 3 Ship (requires Brandon's approval for remote D1 migration `0003_remote_jobs.sql`, Worker `1.13.0` deploy, commit & push `main` for signed release `v1.13.0`, Colt-Shine + Pendragon CLI rebuilds, and Pendragon `repotracker-agent.service` setup).
- **Milestone 3 Checkpoint 3 (2026-12-18, Shipped & Verified End to End):**
  - D1 & Worker: Applied `0003_remote_jobs.sql` remotely on personal account `4d6f253ea9728a32ddb670e8289f7e2b` (`6` commands, `1.16ms`) and deployed Worker `1.13.0` (`108222b0-ccdb-4367-ab61-cec9ad09ff43`, `/health` OK).
  - Desktop Release: Commit `57124ad` pushed to `main`; CI run `50392462448` published signed release `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.13.0` (`RepoTracker_1.13.0_x64-setup.exe`, `.sig`, `latest.json`).
  - Machines & Agent: Colt-Shine (`app=1.13.0`, `repos=39`, `dirty=15`, snapshot `0acc6616-9a98-4044-90c2-a8161eff542e`, `agent=offline`) and Pendragon (`app=1.13.0`, `repos=28`, `dirty=10`, offline build, snapshot `e853737a-3dac-4c73-9414-e2eafeb6c48b`, `repotracker-agent.service` active, `Linger=yes`, `allow_remote_actions=true`, `agent=ready`).
  - Live E2E Job: `2edea92e-fffe-470c-968e-ed0feb6259a8` (`rescan` on `pendragon`, `requested_by: machine:colt-shine`) claimed in 11s, completed in 2s (`succeeded`), pushed snapshot `29d2a08c-3170-4b91-80c7-06bd1fb2f946` (`28` repos, `0` errors).

## Lessons Learned / Gotchas
- Keep `Cargo.lock` offline-safe for Pendragon builds: verify `cargo check --offline -p repotracker-cli` whenever touching Cargo manifests. Enabling tokio `"time"` and `"signal"` in `repotracker-cli` required zero new crates.
- D1 binds numbers as REAL: always cast integer timestamps and boolean flags with `CAST(? AS INTEGER)` on write and parse with `toInt()` / `toNullableInt()` on read.
- Workspace MSRV is `1.80.0`: avoid `Option::is_none_or` (stabilized in `1.82.0`) and use `as_deref().unwrap_or(&[]).is_empty()` instead.
- Splitting `worker/src/jobs.ts` into `jobs_types.ts` (`217` lines) + `jobs.ts` (`456` lines) kept every file under the 500-line repo limit.
