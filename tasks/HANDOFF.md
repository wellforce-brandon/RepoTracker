# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.13.1 Desktop Live; v1.14.0 Milestone 1 Verified Locally)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`HEAD` at `33c963a`; uncommitted working tree holds verified `v1.14.0` Milestone 1)

---

## 1. Current Deployed Baseline (Live Production)

- **Desktop App Release:** Signed NSIS release **`v1.13.1`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.13.1` (commit `33c963a`, CI run `50394016311`, assets `RepoTracker_1.13.1_x64-setup.exe`, `.sig`, `latest.json`). Desktop-only release adding **`Hide GitHub only (N)`** toggle on `All` (`CompareView.tsx`) and local + SQLite Pin/Favorite repos (`RepoTable.tsx`, `CompareView.tsx`, `RepoDetailDrawer.tsx`).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (still running **`1.13.0`**, Version ID `108222b0-ccdb-4367-ab61-cec9ad09ff43`, `/health` ok)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql`, `0002_machine_enrollment.sql`, and `0003_remote_jobs.sql` applied remotely (`0004_pinned_repos.sql` is NOT applied remotely yet; queued for `v1.14.0` Milestone 2 Ship).
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, **24 tools** live until Worker `1.14.0` deploys with **27 tools**).
- **Connected CLIs & Remote Agents (Both Verified Online at `1.13.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.13.0`), `39` repos (`dirty=15`, snapshot `0acc6616-9a98-4044-90c2-a8161eff542e`, `agent=offline` until desktop app updates and opts in via Worker Settings).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.13.0`), `28` repos (`dirty=10`, snapshot `e853737a-3dac-4c73-9414-e2eafeb6c48b`, built offline via `git archive` + `scp`), **`agent=ready`** (`repotracker-agent.service` active, `Linger=yes`, `allow_remote_actions=true`).

---

## 2. Active Product Principles & Guardrails

1. **Designated Handoff Folder (`tasks/handoffs/`):** Every AI resolution handoff tells the AI to create the designated folder if missing, consult `CLAUDE.md`/`AGENTS.md`, and save its reconciliation record to `<handoff_dir>/<date>-<slug>-resolution.md`. All runtimes strictly validate `handoff_dir` as a safe relative path (rejecting `..`, `.`, drive letters, control characters, and `.git`).
2. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean; Tabler Icons only; zero em dashes or double hyphens in prose/templates.

---

## 3. Active Work In Progress: `v1.14.0` Synced Pinned Repos & Full MCP `pinned_only` Parity
Plan: [pinned-repos-mcp-parity.md](file:///C:/Github/RepoTracker/tasks/pinned-repos-mcp-parity.md).

### Milestone 1 Checkpoint 1 (Complete & Verified Locally, Uncommitted on `33c963a`)
- **D1 & Worker:** `worker/migrations/0004_pinned_repos.sql`, `worker/src/pins.ts`, `worker/src/pins_routes.ts` (`GET/POST/DELETE /v1/pins`), `worker/src/mcp_pin_tools.ts` (`list_pinned_repos`, `pin_repo`, `unpin_repo`; **27** MCP tools total). Added `pinned_only: optBool()`, `pinned: boolean`, and pinned-first sorting across `get_overview`, `list_attention`, `list_repos`, `list_worktrees`, `list_stashes`, `compare_machines`, `list_prs`, `review_pull_safety`, and `request_remote_pull_safe` (returns `no_pinned_repos` when `pinned_only: true` and none pinned).
- **Rust Core, CLI, Tauri, & Frontend:** `crates/repotracker-core/src/worker_pins.rs`, `crates/repotracker-cli/src/pins_commands.rs` (`repotracker pins list|add|remove`), `src-tauri/src/commands/worker_pins.rs`, `src/lib/tauri-pins.ts`, and Worker D1 reconciliation/optimistic sync in `src/hooks/usePinnedRepos.ts`.
- **Versions & Docs:** Bumped to `1.14.0` / `1.14.0.0` across workspace crates, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, `worker/test/mcp.test.ts`; updated `CHANGELOG.md`, `README.md`, `skills/review-pull-safety.md`, `skills/repo-radar/SKILL.md`, and `skills/cross-machine-check/SKILL.md`.
- **Local Verification Gates Passed:**
  - Rust: `cargo check --offline -p repotracker-cli`, `cargo test --workspace --all-targets` (`29` passed, `0` failed), `cargo clippy --workspace --all-targets -- -D warnings` (`0` warnings).
  - Worker: `tsc --noEmit` clean, `vitest run` (`6` files, `23` tests passed), `wrangler deploy --dry-run` ok (`1516.20 KiB / gzip: 271.26 KiB`; `worker/dist` removed).
  - Frontend & Lint: Biome `--error-on-warnings` clean across all 15 touched JS/TS/TSX files (fixed `noUselessTernary` info in `worker/src/mcp_pull_safety.ts:201` and re-verified), `tsc --noEmit` clean, root Vitest (`17` files, `58` tests passed), `tsc -b && vite build` ok (`dist/assets/index-BniaC1-X.js 582.44 kB`; `tsconfig.tsbuildinfo` removed).
  - All 15 created/modified source files are under `500` lines; zero stray build artifacts remain.

### Milestone 2 Ship Checklist (Awaiting Brandon's Approval)
1. Verify personal Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`) via `npx wrangler whoami`, apply remote D1 migration `0004_pinned_repos.sql`, deploy Worker `1.14.0`, and verify `/health`.
2. Commit and push `v1.14.0` to `origin/main` (triggers `.github/workflows/release.yml` signed Windows NSIS release `v1.14.0`).
3. Rebuild and install `repotracker 1.14.0` on Colt-Shine and Pendragon (offline `git archive` + `scp`, restart `repotracker-agent.service` on Pendragon, push fresh snapshots using single-line SSH commands so no trailing `\r` hits the CLI).
4. Verify live `GET/POST/DELETE /v1/pins` and MCP `pin_repo`, `list_pinned_repos`, `pinned_only: true`, and `unpin_repo`.

---

## 4. Recently Shipped Releases

### `v1.13.1` Desktop-Only Release (Live at `33c963a`)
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
