# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.17.2 Live: Plans Column Layout, Machine Pill Styling, and T3 Auto-Project Registration Fix)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`ad28793` plus this docs checkpoint; clean working tree)

---

## 1. Current Deployed Baseline (Live Production)

- **Desktop App Release:** Signed NSIS release **`v1.17.2`** live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.17.2` (commit `ad28793`, CI run `50445736364`, assets: `RepoTracker_1.17.2_x64-setup.exe`, `.sig`, `latest.json`). Previous signed releases: `v1.17.1` (CI run `50444257070`), `v1.17.0` (CI run `50410090856`), `v1.16.0` (CI run `50408806878`), and `v1.15.0` (CI run `50405851458`).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.17.1`**, Version ID `03682a9f-d645-4fcf-9258-7f873caff635`, `/health` ok, unauthenticated `POST /mcp` returns `401`, `ALLOW_STATIC_TOKENS = "false"`; no Worker changes in `v1.17.2`)
  - Secrets: `GITHUB_APP_ID` (`6291599`), `GITHUB_APP_PRIVATE_KEY`, and legacy `MCP_TOKEN_HASH` (`MACHINE_TOKENS_JSON` permanently deleted).
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001` through `0008` applied remotely (`0008_snooze_and_plans.sql` applied `3` commands in `0.93ms`; no migration needed for `v1.17.0` through `v1.17.2`, next migration is `0009_...`).
  - GitHub App `repotracker-pr-sync` (`6291599`): active on `wellforce-brandon` (`194678025`) and `boardpandas` (`194678052`). Live `POST /v1/github/sync` synced `41` repos and `18` open PRs (including `boardpandas/supportforge-platform #556`, `boardpandas/tcg #79`, `boardpandas/caravail #19-#24`, `wellforce-brandon/cleaning-planner #1`, `wellforce-brandon/tmnt-sf #2`). Additional orgs surfaced in `github_sync_status` as `missing_installation`: `aumatahq`, `ghost-foundry`, `h3ikablad3`, `redsovereignone`, `support-forge`.
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, legacy Bearer auth `MCP_TOKEN_HASH` still active until swapped to a D1-managed `mcp_tokens` token, **33 tools** live: 19 read-only including deduplicated-by-default `list_plans` and `list_snoozes`, 14 write/admin including `snooze_attention`, `unsnooze_attention`, and `request_remote_t3_handoff`).
- **Connected CLIs & Remote Agents (Both Verified Online at `1.17.2`, Pure D1 Auth, T3 Detected):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.17.2`, snapshot `52c95198-bf1b-4270-b41a-e4c9385b912d`, `token_source=keychain`, `auth=d1`, `agent=offline` until desktop app updates and enables remote actions), T3 detected (`source=t3_home`, `C:\Users\B_StL\.t3\bin\t3.cmd`, `t3 v0.1.17-nightly.20261218.6418`).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.17.2`, built offline in `29.02s`, snapshot `9b83b0cd-4628-411e-a6c4-8572854ee8c2`, `token_source=credentials` mode `600 brandon`, `auth=d1`), **`agent=ready`** (`repotracker-agent.service` active, `Linger=yes`, `allow_remote_actions=true`), T3 detected (`source=runtime_versions`, `/home/brandon/.t3/runtime/versions/0.1.17-nightly.20261218.6418/t3`, `t3 v0.1.17-nightly.20261218.6418`).

---

## 2. Active Product Principles & Guardrails

1. **Designated Handoff Folder (`tasks/handoffs/`):** Every AI resolution handoff tells the AI to create the designated folder if missing, consult `CLAUDE.md`/`AGENTS.md`, and save its reconciliation record to `<handoff_dir>/<date>-<slug>-resolution.md`. All runtimes strictly validate `handoff_dir` as a safe relative path (rejecting `..`, `.`, drive letters, control characters, and `.git`).
2. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean; Tabler Icons only; zero em dashes or double hyphens in prose/templates.

---

## 3. Recently Shipped Releases

### `v1.17.2` Plans Column Layout, Machine Pill Styling & T3 Auto-Project Registration Fix (Live)
- **Shipped Commit & Release:** Commit `ad28793` pushed to `main` (Release CI run `50445736364`, `completed` / `success`). Signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.17.2` (`RepoTracker_1.17.2_x64-setup.exe` 6417040 bytes, `RepoTracker_1.17.2_x64-setup.exe.sig` 444 bytes, `latest.json` 1455 bytes). Worker remains live at `1.17.1` (Version ID `03682a9f-d645-4fcf-9258-7f873caff635`, no backend changes).
- **Features & Fixes Shipped:**
  - **Plans Column Layout & Machine Pill Styling:** Exported `PLANS_GRID_COLS` in `src/components/dashboard/PlanRow.tsx` (`140` lines) to separate `Plan`, `Repository`, `Machines`, and `Tasks` into aligned columns with a sticky header in `PlansView.tsx` (`242` lines). Repository tags use neutral square-cornered bordered monospace chips with `IconFolder`; machine pills use `rounded-full` primary-tinted pills with blue `IconServer` (amber warning tint when uncommitted in a multi-machine group) across both Plans and `PullReviewRow.tsx` (`136` lines).
  - **T3 Code Auto-Project Registration Matcher (bundled from sibling thread):** Updated `is_missing_project_error` in `crates/repotracker-core/src/t3_launcher.rs` (`483` lines) to also match `"no t3 code project"` and `"project matches"`, check combined `stderr` + `stdout` before auto-running `t3 project add <repo_path>`, and fall back to `stdout` when reporting registration errors, with `detects_missing_project_errors` in `crates/repotracker-core/tests/t3_launcher_integration.rs` (`92` lines).
- **Live Verification Passed:**
  - **Colt-Shine CLI `1.17.2`:** Built in `16.44s`; `t3 status --json` ok (`source=t3_home`, `t3 v0.1.17-nightly.20261218.6418`); pushed snapshot `52c95198-bf1b-4270-b41a-e4c9385b912d`.
  - **Pendragon CLI `1.17.2`:** Built offline in `29.02s`; `repotracker-agent.service` restarted (`active`); `t3 status --json` ok (`source=runtime_versions`, `t3 v0.1.17-nightly.20261218.6418`); pushed snapshot `9b83b0cd-4628-411e-a6c4-8572854ee8c2`.
- **Next Actions:** Update Colt-Shine Desktop App to signed `v1.17.2` via Settings > Check for Updates, confirm the Plans columns and distinct machine pills look right, and test `Run in T3 Code` against an unregistered repo.

### `v1.17.1` Cross-Machine Plan Deduplication (Desktop UI & MCP `list_plans`) (Live)
- **Shipped Commit, Worker & Release:** Commit `eb3d6f7` pushed to `main` (Release CI run `50444257070`, `completed` / `success`). Signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.17.1` (`RepoTracker_1.17.1_x64-setup.exe` 6414465 bytes, `RepoTracker_1.17.1_x64-setup.exe.sig` 444 bytes, `latest.json` 1455 bytes). Deployed Worker `1.17.1` (Version ID `03682a9f-d645-4fcf-9258-7f873caff635`, `1584.77 KiB / gzip: 286.66 KiB`, `ALLOW_STATIC_TOKENS = "false"`, `/health` ok, unauthenticated `POST /mcp` returns `401`, no D1 migration needed beyond `0008_snooze_and_plans.sql`). CLIs remain at `1.17.0` (no CLI changes).
- **Features Shipped:**
  - **Desktop Plans Deduplication & Pagination:** Added `src/types/plans.ts` + `src/components/dashboard/PlanRow.tsx`, updated `PlansView.tsx` and `DashboardShell.tsx` sidebar badge (`countDistinctOpenPlans`), and updated `fetch_plans` in `crates/repotracker-core/src/worker_snooze.rs` to paginate across `next_cursor` (up to 25 pages with duplicate-cursor guard) so plan copies past item 200 are never dropped. Each distinct plan renders once with clickable badges for every machine where it lives, `(openTasks)` counts when diverged, and warning tints on uncommitted copies.
  - **Worker & MCP `list_plans` Deduplication:** Added `deduplicatePlanItems` and optional `deduplicate` param on `GET /v1/plans` (default `false` for backward compatibility with older desktop clients) in `worker/src/plans.ts` (`376` lines). Updated MCP `list_plans` in `worker/src/mcp_snooze_tools.ts` (`141` lines) to deduplicate by default with `machines`, `machine_details`, `counts_differ`, `has_uncommitted`, and `raw_machine_entries` summary metadata (pass `deduplicate: false` for raw per-machine rows).
- **Next Actions:** Update Colt-Shine Desktop App to signed `v1.17.1` via Settings > Check for Updates, verify the Plans view shows one row per plan with clickable machine badges, and verify `list_plans` through the Wellforce MCP Hub returns deduplicated rows.

### `v1.17.0` One-Click T3 Code Handoff Launcher (Live)
Plan: [t3code-handoff-launcher.md](file:///C:/Github/RepoTracker/tasks/t3code-handoff-launcher.md).

- **Shipped Commit, Worker & Release:** Commit `62082ab` pushed to `main` (Release CI run `50410090856`, `completed` / `success`). Signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.17.0` (`RepoTracker_1.17.0_x64-setup.exe` 6443350 bytes, `RepoTracker_1.17.0_x64-setup.exe.sig` 444 bytes, `latest.json` 1455 bytes). Deployed Worker `1.17.0` (Version ID `fe6fa0f9-ac23-4410-9472-946d6bcf221f`, `1579.23 KiB / gzip: 285.08 KiB`, `ALLOW_STATIC_TOKENS = "false"`, `/health` ok, unauthenticated `POST /mcp` returns `401`, no D1 migration needed beyond `0008_snooze_and_plans.sql`).
- **Features Shipped:**
  - **Shared Rust T3 Launcher (`crates/repotracker-core/src/t3_launcher.rs`):** Auto-discovers `t3` via `T3_BIN`, `~/.t3/bin/t3.cmd` or `t3`, `PATH`, or newest `~/.t3/runtime/versions/*/t3` by mtime; invokes `.cmd`/`.bat` via `cmd /C` with `CREATE_NO_WINDOW`; validates paired `provider`/`model` slugs; pipes prompt over stdin; auto-runs `t3 project add` once on missing project; optionally saves handoff into `<repo>/<handoff_dir>/`; focuses T3 locally via `t3 app`.
  - **CLI & Remote Agent Execution:** Added `repotracker t3 status [--json]` (`t3_commands.rs`) and `launch_t3_handoff` job handler (`job_executor.rs`) that re-scans configured `scan_roots` without fetch, refuses unknown `repo_key`, generates a fresh live handoff on the target machine, and launches T3 with `focus_app: false`.
  - **Worker & MCP Tool #33:** Added strict allowlisted `launch_t3_handoff` action validation (`jobs_types.ts`) and write-scope MCP tool `request_remote_t3_handoff` (`mcp_job_tools.ts`, enforcing `accept_jobs_from` and `McpScope`).
  - **Desktop UI & Settings:** Added `AiLauncherSettings.tsx` under Settings (`t3_provider`, `t3_model`, `t3_auto_save_handoff`) and **`Run in T3 Code`** buttons next to **`AI handoff to resolve`** in `PullHandoffBar.tsx`, `PullReviewRow.tsx`, and `PullReviewView.tsx`, with live banner status and clickable **`Open in T3 Code`** / **`Open thread`** links in `RemotePullJobsBanner.tsx`.
- **Live Verification Passed:**
  - Colt-Shine CLI `1.17.0`: `t3 status --json` returned `available: true`, `source: "t3_home"`, `C:\Users\B_StL\.t3\bin\t3.cmd`, `t3 v0.1.17-nightly.20261218.6418`; pushed snapshot `78a865db-8e18-4962-a137-822d14a3102b` (`repos=39`, `dirty=15`, `auth=d1`).
  - Pendragon CLI `1.17.0`: built offline in `24.76s`, `repotracker-agent.service` active (`agent=ready`), `t3 status --json` returned `available: true`, `source: "runtime_versions"`, `/home/brandon/.t3/runtime/versions/0.1.17-nightly.20261218.6418/t3`, `t3 v0.1.17-nightly.20261218.6418`; pushed snapshot `3380c57d-352a-41b8-b4aa-66baf936691a` (`repos=29`, `dirty=10`, `auth=d1`).
- **Next Actions:** Update Colt-Shine Desktop App to signed `v1.17.0` via Settings > Updates and test clicking **`Run in T3 Code`** on both a local Colt-Shine repo and a Pendragon repo. File-limit headroom to watch: `crates/repotracker-cli/src/main.rs` (`495` lines), `worker/src/jobs_types.ts` (`486` lines), `crates/repotracker-core/src/t3_launcher.rs` (`475` lines), and `src/components/dashboard/PullReviewView.tsx` (`291` lines).

### `v1.16.0` Cleanup Workbench, Plans View, Attention Snooze & Opt-In Auto-Fetch (Live)
Plan: [cleanup-plans-snooze.md](file:///C:/Github/RepoTracker/tasks/cleanup-plans-snooze.md).

- **Shipped Commit & Worker:** Commit `a85632a` pushed to `main` (Release CI run `50408806878`). Applied remote D1 migration `0008_snooze_and_plans.sql` (`3` commands, `0.93ms`) and deployed Worker `1.16.0` (Version ID `1e60689c-31aa-4304-87f4-debd040ca61e`, `1573.38 KiB / gzip: 284.04 KiB`, `ALLOW_STATIC_TOKENS = "false"` preserved, `/health` ok, unauthenticated `POST /mcp` returns `401`).
- **Features Shipped:**
  - **Plans View & `list_plans`:** `probe_plans.rs` scans tracked and untracked Markdown files in `tasks/` and `plans/` (title, open `- [ ]` count, done `- [x]` count, committed status, handoff tagging); exposed via `GET /v1/plans`, read-only MCP tool `list_plans`, CLI `repotracker plans`, and top-level **Plans** desktop view (`PlansView.tsx`).
  - **Attention Snooze & Radar Change Feed:** `attention_snoozes` table (`0008`), `GET /v1/attention/snoozes`, `POST /v1/attention/snooze`, `DELETE /v1/attention/snooze`, MCP tools `list_snoozes` (`read`), `snooze_attention` (`write`), `unsnooze_attention` (`write`), inline Radar snooze/unsnooze controls (`RadarItemRow.tsx`), and collapsible 24h/7d `RadarChangesBanner.tsx` backed by `GET /v1/attention/changes`.
  - **Stash Previews & Guarded Cleanup:** `StashEntry` SHA + numstat file/line counts, `cleanup_actions.rs` (`inspect_stash`, SHA-verified `drop_stash`, live-verified `remove_safe_worktree`, `batch_remove_safe_worktrees`, strict `delete_merged_branch` with `-d`), agent worktree triage buckets (`safe_to_remove`, `unique_commits`, `dirty`) on `list_worktrees` and `RepoWorktreesSection.tsx`, CLI `repotracker cleanup`, and local-only Desktop UI controls.
  - **Opt-In Per-Repo Scheduled Fetch:** `auto_fetch_repos` and `auto_fetch_interval_hours` (default 24h via `.git/FETCH_HEAD` mtime), CLI `config add-auto-fetch` / `remove-auto-fetch`, Settings `AutoFetchSettingsSection.tsx`, and Repo Detail `Auto-fetch` badge (`RepoDrawerMetaBadges.tsx`).
- **Live Verification Passed:**
  - Both CLIs rebuilt offline and verified live at `1.16.0`: Colt-Shine (`39` repos, snapshot `96bb0f9c-4eae-4adf-ba5f-53854d727514`) and Pendragon (`29` repos, `agent=ready`, snapshot `7271f781-9172-43a1-9e95-3c3a8e09c704`, built offline in `25.22s`).
  - Live `GET /v1/plans?has_open_tasks=true` returned `HTTP 200` (`total: 183`, `uncommitted: 3`, `committed: 180`).
  - Live `POST /v1/attention/snooze` and `DELETE /v1/attention/snooze` roundtrip returned `HTTP 200` (`removed: true`).
- **Notes for `v1.17.0`:** `DashboardShell.tsx` was slimmed to `231` lines (extracted `DashboardMainContent.tsx`), all React components are strictly under `300` lines, `worker/src/mcp_queries_detail.ts` is `484` lines, `worker/src/app.ts` is `102` lines, and `PullHandoffBar.tsx` was untouched (`166` lines). Next D1 migration is `0009_...`.

### `v1.15.0` Security Hardening, `list_changes`, GitHub App Sync Code & Managed Tokens (Live)
Plan: [security-jobs-github-app.md](file:///C:/Github/RepoTracker/tasks/security-jobs-github-app.md).

- **Shipped Commit & Worker:** Commit `0c412b3` pushed to `main` (Release CI run `50405851458`). Applied remote D1 migrations `0005` (`10` commands, `2.30ms`), `0006` (`2` commands, `0.43ms`), and `0007` (`7` commands, `1.40ms`). Deployed Worker `1.15.0` (Version ID `dd334b22-f947-4de1-aeda-df64e6cbeda9`, `/health` OK, unauthenticated `POST /mcp` returns `401`).
- **Live Auto-Exchange & E2E Verification:**
  - Colt-Shine (`1.15.0`) auto-exchanged its legacy static token into Windows Credential Manager (`token_source=keychain`, `auth=both`, `tokens=2`, `39` repos).
  - Pendragon (`1.15.0`, built offline in `22.20s`) auto-exchanged into `~/.config/repotracker/credentials` (`600 brandon`, `token_source=credentials`, `auth=both`, `tokens=2`, `agent=ready`).
  - Live `GET /v1/attention/changes?since=0&limit=2` returned `HTTP 200` (`appeared_count: 113`, `resolved_count: 1`).
  - Live member isolation check: Pendragon `POST /v1/pairing-codes` returned `HTTP 403`.
  - Live remote `rescan` job `9beb5605-8490-4c71-929f-08606662e5c0` claimed in 8s, succeeded in 3s, pushed snapshot `52b7f794-c1b2-4981-ba87-d8bb57739a3b` (`29` repos, `0` errors).
- **Remaining Manual External Steps:** (1) Update Colt-Shine Desktop App to signed `v1.15.0` via Settings > Updates; (2) Mint a D1-managed `mcp_tokens` token in Settings > MCP Access Tokens, swap Wellforce MCP Hub (`custom:repotracker`), then delete legacy `MCP_TOKEN_HASH`; (3) Optionally install `repotracker-pr-sync` on `aumatahq`, `ghost-foundry`, `h3ikablad3`, `redsovereignone`, and `support-forge`, and delete the downloaded `.pem` file from `Downloads`.

### `v1.14.1` Desktop-Only Release (Shipped at `ff44128`)
- CI run `50401403527` (`completed` / `success`); signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.14.1` (`RepoTracker_1.14.1_x64-setup.exe`, `.sig`, `latest.json`). Worker, D1, and CLIs remain on `1.14.0` (no backend changes).
- Normalized `githubUrl` (fallback `cloneUrl`) in `effectiveCompareKey()` (`src/types/compare.ts`) so Colt-Shine `remote_only` rows merge into the same card as clones on other machines instead of duplicating as `local:colt-shine:<name>`.
- Computed `missingMachines` and branch/SHA/unpushed/dirty/stash diffs from cloned entries only so uncloned `remote_only` entries do not pollute `Differences` or trigger bogus `branch differs` tags.
- Extracted `CompareToolbar.tsx` (`122` lines; `CompareView.tsx` at `225` lines) with explicit `GitHub only: Hidden (N)` / `GitHub only: Shown (N)` toggle labels, matching `Pinned (N)` filter button, and cloned-entry pin preference.

### `v1.14.0` Synced Pinned Repos & Full MCP `pinned_only` Parity (Shipped & Verified)
Plan: [pinned-repos-mcp-parity.md](file:///C:/Github/RepoTracker/tasks/pinned-repos-mcp-parity.md).

- **Shipped Commit & Release (`17c8b69`):** CI run `50397040073` (`completed` / `success`); signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.14.0` (`RepoTracker_1.14.0_x64-setup.exe`, `.sig`, `latest.json`).
- **Cloudflare Migration & Deploy:** Applied `0004_pinned_repos.sql` remotely (`3` commands, `1.10ms`) on personal account `4d6f253ea9728a32ddb670e8289f7e2b` and deployed Worker `1.14.0` (`d64b17a1-c1da-4977-afe6-f15f5c82a2cb`, `/health` OK, unauthenticated `POST /mcp` returns `401`).
- **Live End-to-End Verification:**
  - Both `colt-shine` (`app=1.14.0`, `repos=39`, `dirty=15`, snapshot `ebff25ab-c10d-4b94-b74b-9de7f6288124`, `agent=offline`) and `pendragon` (`app=1.14.0`, `repos=28`, `dirty=10`, snapshot `ba095128-b5fc-49b5-bda8-eb2103a33633`, `agent=ready`) are online.
  - Pinned `github.com/wellforce-brandon/repotracker` via Colt-Shine CLI (`POST /v1/pins`); Pendragon immediately saw it via `GET /v1/pins` (`pinned_by: machine:colt-shine`, `pinned_at: 1797631210`).
  - Confirmed live `pinned_only=true` filtering on `/v1/repos` (`repos: 1`, `all_pinned=True`), `/v1/attention` (`items: 0`, `all_pinned=True`), and `/v1/pull-safety` (`items: 0`, `summary.total: 0`, `all_pinned=True`), then removed the test pin (`count: 0`).
  - Next: update Colt-Shine Desktop App to `v1.14.0` via Settings and verify `list_pinned_repos`, `pin_repo`, `pinned_only: true`, and `unpin_repo` through Wellforce MCP Hub (`custom:repotracker`, **27 tools**).

### `v1.13.1` Desktop-Only Release (Shipped at `33c963a`)
- CI run `50394016311` (`completed` / `success`); signed assets live at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.13.1` (`RepoTracker_1.13.1_x64-setup.exe`, `.sig`, `latest.json`).
- Added **`Hide GitHub only (N)`** toggle on `All` (`CompareView.tsx`) and local + SQLite Pin/Favorite repos (`RepoTable.tsx`, `CompareView.tsx`, `RepoDetailDrawer.tsx`).

### `v1.13.0` Cross-Machine Remote Actions (Live on Worker & CLIs)
Plan: [remote-machine-actions.md](file:///C:/Github/RepoTracker/tasks/remote-machine-actions.md).

- **Shipped Commit & Release (`57124ad`):** CI run `50392462448` uploaded signed assets (`RepoTracker_1.13.0_x64-setup.exe`, `.sig`, `latest.json`) to `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.13.0`.
- **Cloudflare Migration & Deploy:** Applied `0003_remote_jobs.sql` remotely (`6` commands, `1.16ms`) and deployed Worker `1.13.0` (`108222b0-ccdb-4367-ab61-cec9ad09ff43`, `/health` OK).
- **Live End-to-End Verification:**
  - `repotracker machines list` confirmed `colt-shine` (`app=1.13.0`, `agent=offline`) and `pendragon` (`app=1.13.0`, `agent=ready`).
  - Queued live remote `rescan` job `2edea92e-fffe-470c-968e-ed0feb6259a8` for `pendragon` (`warning: null`); Pendragon claimed it in 11s, finished in 2s (`status: succeeded`), and pushed snapshot `29d2a08c-3170-4b91-80c7-06bd1fb2f946` (`28` repos, `0` errors).

### `v1.12.1` Designated Handoff Folder & Save Button (Shipped & Verified)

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
