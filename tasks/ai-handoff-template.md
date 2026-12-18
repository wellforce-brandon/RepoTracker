# RepoTracker v1.12.x Plan: Deterministic "AI handoff to resolve" & Designated Handoff Folder

## Goal
Generate a paste-ready, deterministic Markdown handoff brief for any repository that is stuck or requires extra steps (zero LLM API calls, zero working-tree writes), instruct the AI to save its audit and resolution plan into a designated relative folder (default `tasks/handoffs/`, configurable and auto-created if missing), and expose both clipboard copy and local save actions across Desktop UI, CLI, and MCP tool #20.

## Milestones

### v1.12.0 Milestone 1 & 2 (Shipped & Verified)
- Deployed Worker `1.12.0` (`270911cd-e81c-4dc1-9ea2-66d8e6c672bc`) with `GET /v1/handoff` and MCP tool #20 `generate_repo_handoff`; pushed `2dacca2`; CI run `50384873683` published signed release `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.12.0`.
- Rebuilt & pushed `repotracker 1.12.0` on Colt-Shine (`39` repos) and Pendragon (`28` repos, offline build); verified live `GET /v1/handoff` returning the `tcg` brief.

### v1.12.1 Milestone 1: Designated Handoff Folder (`tasks/handoffs`), Auto-Create Save Action, & Settings Input (Complete & Verified)
- Added `crates/repotracker-core/src/handoff_fs.rs` (`128` lines: `DEFAULT_HANDOFF_DIR`, `SavedHandoffFile`, `sanitize_handoff_dir`, `build_handoff_filename`, `utc_today_ymd`, `save_repo_handoff_file`) and `crates/repotracker-core/tests/handoff_integration.rs` (`3` tests).
- Updated `crates/repotracker-core/src/handoff.rs` (`449` lines), `config.rs` (`handoff_dir` with serde default), CLI `repotracker handoff --handoff-dir <REL_PATH> --write`, and Tauri IPC `save_repo_handoff_file_cmd`.
- Updated `worker/src/handoff.ts` (`434` lines: `?handoff_dir=`, traversal guard returning HTTP `400`), `worker/src/mcp_tools.ts` (`handoff_dir` arg), and `worker/test/mcp.test.ts`.
- Updated `src/lib/repo-handoff.ts` (`327` lines) + `repo-handoff.test.ts` (`4` tests), `src/hooks/useConfig.ts` (`handoff_dir` `ConfigKey`), `src/hooks/useHandoffDir.ts` (`25` lines), `src/components/settings/GeneralSettings.tsx` (`178` lines), and `src/components/dashboard/PullHandoffBar.tsx` (`166` lines: **`Save to <folder>`** local action).
- Bumped versions to `1.12.1` / `1.12.1.0`, updated `skills/review-pull-safety.md`, `CHANGELOG.md`, and `README.md`.

### v1.12.1 Milestone 2: Ship (`v1.12.1`) (Shipped & Verified)
- Deployed Worker `1.12.1` (`0eba2f97-cad4-4fdc-81fd-b66480136e96`, `/health` ok); pushed `447c225`; CI run `50387047435` published signed release `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.12.1` (`RepoTracker_1.12.1_x64-setup.exe`, `.sig`, `latest.json`).
- Rebuilt and pushed `repotracker 1.12.1` on Colt-Shine (`39` repos, `dirty=15`, snapshot `6fef292a-e719-4da6-81a1-0b4bba308d6c`) and Pendragon (`28` repos, `dirty=10`, offline build, snapshot `d6d4667c-79c5-4c7a-9ee6-7c221128dd88`).
- Verified live `GET /v1/handoff?repo_key=github.com/boardpandas/tcg&machine=pendragon` returning `count: 1`, `handoff_dir: tasks/handoffs`, and `## Handoff Tracking & Designated Folder` targeting `tasks/handoffs/2026-12-18-tcg-resolution.md`.

## Progress Checkpoints
- **v1.12.0 Checkpoint 2 (2026-12-18, Shipped & Verified):** Worker `270911cd-e81c-4dc1-9ea2-66d8e6c672bc`, release commit `2dacca2`, CI run `50384873683`, signed release `v1.12.0`, both machines online at `app=1.12.0`.
- **v1.12.1 Checkpoint 1 (2026-12-18, Milestone 1 Complete & Verified at HEAD `2dacca2`):**
  - Rust: `cargo test --workspace --all-targets` passed `28` tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 8, `handoff_integration`: 3, `pull_safety_integration`: 5, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy --workspace --all-targets -- -D warnings` passed with `0` warnings.
  - Live read-only sample: `cargo run -q -p repotracker-cli -- handoff --repo C:\Github\BP` emitted `## Handoff Tracking & Designated Folder` targeting `tasks/handoffs/2026-12-18-bp-resolution.md` with folder creation instructions.
  - Worker: `typecheck` passed, `vitest run` (`4` files, `17` tests), Wrangler dry-run `bundle ok` (`1473.75 KiB / gzip 263.20 KiB`).
  - Root frontend: Biome `--error-on-warnings` clean, `tsc --noEmit` exit `0`, `vitest run` (`13` files, `46` tests), `tsc -b && vite build` succeeded. See [HANDOFF.md](file:///C:/Github/RepoTracker/tasks/HANDOFF.md).
- **v1.12.1 Checkpoint 2 (2026-12-18, Shipped & Verified):** Worker `0eba2f97-cad4-4fdc-81fd-b66480136e96`, release commit `447c225`, CI run `50387047435`, signed release `v1.12.1`, both machines online at `app=1.12.1`.

## Lessons Learned / Gotchas
- **Biome `noControlCharactersInRegex` forbids `[\u0000-\u001f\u007f]` regex literals**: Use a simple `charCodeAt` loop (`code < 0x20 || code === 0x7f`) to reject control characters in relative path sanitizers cleanly without disabling lint rules.
- **Avoid prop drilling `handoffDir` through `DashboardShell.tsx`**: Reading `handoff_dir` via a small `useHandoffDir` hook kept `DashboardShell.tsx` at `295` lines (`< 300`) and `PullReviewView.tsx` at `295` lines (`< 300`).
