# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.14.1 Desktop Live; Worker, D1 & CLIs at v1.14.0)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`ff44128` plus this docs checkpoint; clean working tree)

---

## 1. Current Deployed Baseline (Live Production)

- **Desktop App Release:** Signed NSIS release **`v1.14.1`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.14.1` (commit `ff44128`, CI run `50401403527`, assets `RepoTracker_1.14.1_x64-setup.exe`, `.sig`, `latest.json`). Desktop-only patch fixing duplicate `All` view cards for `remote_only` repos, clarifying the `GitHub only: Hidden / Shown (N)` toggle, computing diffs from cloned entries only, and adding `Pinned (N)` filter to `All`.
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.14.0`**, Version ID `d64b17a1-c1da-4977-afe6-f15f5c82a2cb`, `/health` ok, unauthenticated `POST /mcp` returns `401`)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql`, `0002_machine_enrollment.sql`, `0003_remote_jobs.sql`, and `0004_pinned_repos.sql` applied remotely.
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, **27 tools** live including `list_pinned_repos`, `pin_repo`, `unpin_repo`, and `pinned_only` across all 9 query/action tools).
- **Connected CLIs & Remote Agents (Both Verified Online at `1.14.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.14.0`), `39` repos (`dirty=15`, snapshot `ebff25ab-c10d-4b94-b74b-9de7f6288124`, `agent=offline` until desktop app updates and opts in via Worker Settings).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.14.0`), `28` repos (`dirty=10`, snapshot `ba095128-b5fc-49b5-bda8-eb2103a33633`, built offline via `git archive` + `scp`), **`agent=ready`** (`repotracker-agent.service` active, `Linger=yes`, `allow_remote_actions=true`).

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
