# RepoTracker v1.17.0 Plan: One-Click T3 Code Handoff Launcher

## Goal
Let Brandon launch an AI resolution handoff thread directly inside **T3 Code** for both **Colt-Shine** (local instant launch via `t3` CLI) and **Pendragon** (via the existing `remote_jobs` queue and `repotracker-agent.service` running on Pendragon's T3 Code server), without SSH or copy-paste.

## Architecture
1. **Shared Rust launcher (`crates/repotracker-core/src/t3_launcher.rs`):**
   - Resolves `t3` dynamically (`T3_BIN` env, `~/.t3/bin/t3.cmd` or `t3`, `PATH`, or newest `~/.t3/runtime/versions/*/t3` so Pendragon works out of the box without adding `t3` to `PATH`).
   - Validates optional `provider` and `model` as paired strict slugs, sanitizes `title`, optionally saves the handoff into `<repo>/<handoff_dir>/` via `handoff_fs`, pipes the full markdown prompt via stdin to `t3 thread start --generate-title --title <title> [--provider <p> --model <m>] <repo_path> - --json`, auto-registers missing projects once via `t3 project add <repo_path>`, and focuses T3 Code locally via `t3 app <repo_path>`.
2. **Remote job action (`launch_t3_handoff`, no D1 migration):**
   - Strictly allowlisted payload `{ repo_key, title?, handoff_dir?, save_handoff_file?, provider?, model? }`.
   - Remote agent re-scans configured `scan_roots` (no fetch), refuses any unknown `repo_key`, generates the fresh handoff locally right at launch time, starts the thread on Pendragon's T3 Code server with `focus_app: false`, and returns `{ action, repo_key, repo_name, thread_id, project_id, link, title, saved_relative_path }`.
   - Exposed in MCP as `request_remote_t3_handoff` (write scope only, enforcing `v1.15.0` `accept_jobs_from` and `McpScope`).
3. **Desktop UI & Settings:**
   - **Settings -> AI Launcher (`AiLauncherSettings.tsx`):** Shows detected `t3` status/path, auto-save toggle, and optional paired Provider/Model override.
   - **Pull Review rows & Repo Detail Drawer (`PullHandoffBar.tsx`):** Adds **`Run in T3 Code`** button next to **`AI handoff to resolve`** (instant local launch with clickable thread link on Colt-Shine; queued remote job with live banner and clickable thread link on Pendragon).

## Phases
- **Foundation:** `t3_launcher.rs`, `worker_jobs.rs` payload fields, `job_executor.rs` `launch_t3_handoff` handler, CLI `repotracker t3 status [--json]`.
- **Core:** Worker `jobs_types.ts` + `jobs.ts` validation, MCP `request_remote_t3_handoff`, unit tests.
- **Polish:** Tauri IPC commands (`t3_launcher.rs`, `worker_jobs.rs`), frontend hooks, `AiLauncherSettings.tsx`, `PullHandoffBar.tsx`, `RemotePullJobsBanner.tsx`, version bump `1.17.0` / `1.17.0.0`, docs.
- **Ship:** Full Rust/Worker/Frontend gates, Worker `1.17.0` deploy on personal account `4d6f253ea9728a32ddb670e8289f7e2b`, push `v1.17.0` to `origin/main` for signed Windows release, Colt-Shine + Pendragon CLI rebuilds and `t3 status` checks, and `HANDOFF.md` checkpoint.

## Progress Checkpoints
- Plan created: 2026-12-18 (starting cleanly on `v1.16.0` baseline `e9fb8d8` after handoff from sibling thread `0bd41d36`).
- Ship checkpoint: 2026-12-18 (`v1.17.0` shipped live and verified).
  - Code commit pushed to `origin/main`: `62082ab` (`feat(v1.17.0): add one-click T3 Code handoff launcher for local and remote machines`).
  - Worker `1.17.0` deployed on personal account `4d6f253ea9728a32ddb670e8289f7e2b`: Version ID `fe6fa0f9-ac23-4410-9472-946d6bcf221f` (`ALLOW_STATIC_TOKENS = "false"`, `/health` ok, unauthenticated `POST /mcp` returns `401`, 33 MCP tools: 19 read-only and 14 write/admin including `request_remote_t3_handoff`; no D1 migration beyond `0008_snooze_and_plans.sql`).
  - Release CI run `50410090856` (`https://github.com/wellforce-brandon/RepoTracker/actions/runs/50410090856`) completed with `success`; signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.17.0` (`RepoTracker_1.17.0_x64-setup.exe` 6443350 bytes, `RepoTracker_1.17.0_x64-setup.exe.sig` 444 bytes, `latest.json` 1455 bytes).
  - Colt-Shine CLI `1.17.0`: pushed snapshot `78a865db-8e18-4962-a137-822d14a3102b` (`repos=39`, `dirty=15`, `auth=d1`, `agent=offline`); `t3 status --json` reported `available: true`, `source: "t3_home"`, `binary_path: "C:\\Users\\B_StL\\.t3\\bin\\t3.cmd"`, `version: "t3 v0.1.17-nightly.20261218.6418"`.
  - Pendragon CLI `1.17.0`: built offline in 24.76s, `repotracker-agent.service` restarted (`active`, `agent=ready`), pushed snapshot `3380c57d-352a-41b8-b4aa-66baf936691a` (`repos=29`, `dirty=10`, `auth=d1`); `t3 status --json` reported `available: true`, `source: "runtime_versions"`, `binary_path: "/home/brandon/.t3/runtime/versions/0.1.17-nightly.20261218.6418/t3"`, `version: "t3 v0.1.17-nightly.20261218.6418"`.
  - File-limit headroom for next work: `crates/repotracker-cli/src/main.rs` (`495` lines), `worker/src/jobs_types.ts` (`486` lines), `crates/repotracker-core/src/t3_launcher.rs` (`475` lines), `src/components/dashboard/PullReviewView.tsx` (`291` lines).

## Lessons Learned / Gotchas
- On Pendragon, `t3` is not in `PATH` or `~/.t3/bin`; the running server binary lives under `~/.t3/runtime/versions/<version>/t3`, so scanning `runtime/versions/*/t3` by mtime keeps launcher discovery resilient across T3 updates.
- On Windows, `~/.t3/bin/t3.cmd` must be invoked through `cmd.exe /C` with `CREATE_NO_WINDOW` (`hidden_command`) so release GUI builds do not flash a console window.
- `t3 thread start` requires `--provider` and `--model` to be passed together; validate both-or-neither on both Rust and Worker boundaries.
- Keep `crates/repotracker-cli/src/main.rs` (491 lines at `v1.16.0`) and `worker/src/jobs_types.ts` (353 lines at `v1.16.0`) strictly under 500 lines and every React component strictly under 300 lines.
