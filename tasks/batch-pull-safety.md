# RepoTracker v1.11.0 Plan: Batch Pull Safety Review View & Safe Local Fast-Forward Queue

## Goal
Give Brandon a single **Pull Review** view across all machines that groups behind repositories by Pull Safety verdict (`Safe to Fast-Forward`, `Needs Safety Stash`, `Blocked`, `Diverged / Other Branch`), lets him select clean local repos for a confirmation-guarded **Fast-Forward Safe Repos** batch action with live progress animation, and provides matching dry-run-by-default CLI support (`repotracker pull-safe`).

## Milestones

### Milestone 1: Batch Engine, CLI `pull-safe`, Desktop Pull Review UI, & Local Verification (Complete & Verified)
- Extended `crates/repotracker-core/src/pull_actions.rs` (`328` lines) with `BatchPullItemResult`, `BatchSafePullSummary`, `process_single_batch_ff_repo`, and `batch_safe_fast_forward_repos`, strictly refusing anything other than `SafeFastForward && safe_to_ff && ahead == 0 && behind > 0 && zero overlaps && zero conflicts`.
- Added 3-repo batch integration test in `crates/repotracker-core/tests/pull_safety_integration.rs`.
- Added dry-run-by-default CLI command `repotracker pull-safe` (`--root`, `--fetch`, `--apply`, `--json`, `--safe-directory`) in `crates/repotracker-cli/src/pull_commands.rs` (`174` lines).
- Added `batch_safe_fast_forward_repos_cmd` emitting `"pull_safety:batch_progress"` events in `src-tauri/src/commands/pull_safety.rs` and registered it in `src-tauri/src/lib.rs`.
- Added frontend batch types (`src/types/pull-safety.ts` + `pull-safety.test.ts`), pure grouping logic (`src/types/pull-review.ts` + `pull-review.test.ts`), `PullReviewRow.tsx` (`115` lines), `PullReviewBatchBar.tsx` (`172` lines), `PullReviewView.tsx` (`295` lines), **Pull Review** sidebar view (`DashboardSidebar.tsx`, `DashboardHeader.tsx`, `DashboardShell.tsx` at `298` lines, `App.tsx`), and fixed `PullSafetyPanel.tsx` (`246` lines) header wrapping spotted in Brandon's `v1.10.0` screenshot.
- Bumped versions to `1.11.0` / `1.11.0.0`, updated `skills/review-pull-safety.md`, `CHANGELOG.md`, and `README.md`.

### Milestone 2: Ship (`v1.11.0`) (Complete & Verified)
- Deployed Worker `1.11.0` (`c9532c1b-1f56-4a59-9537-419ea18caf83`) to personal account `4d6f253ea9728a32ddb670e8289f7e2b` (`/health` HTTP `200`), pushed `8520208` triggering signed CI release `v1.11.0` (`50377979467`), and upgraded Colt-Shine & Pendragon CLIs to `1.11.0` with live snapshots pushed.

## Progress Checkpoints
- **Checkpoint 1 (2026-12-18, Milestone 1 Complete & Verified at HEAD `21eec77`):**
  - Rust: `cargo test --workspace --all-targets` passed `24` tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 7, `pull_safety_integration`: 5, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy --workspace --all-targets -- -D warnings` passed with `0` warnings.
  - Live read-only smoke test: `cargo run -q -p repotracker-cli -- pull-safe --json` identified `9` eligible clean behind repos and safely skipped `8` blocked/dirty/diverged behind repos on Colt-Shine.
  - Worker: `pnpm --dir worker run typecheck`, `vitest run` (`4` files, `17` tests), and `wrangler deploy --dry-run` (`bundle ok`, `1456.37 KiB / gzip 257.97 KiB`) passed.
  - Root frontend: Biome `--error-on-warnings` clean across all modified/created TS/TSX files, `tsc --noEmit` exit `0`, `vitest run` (`12` files, `42` tests), and `tsc -b && vite build` succeeded.
- **Checkpoint 2 (2026-12-18, `v1.11.0` Shipped & Verified):**
  - Worker `1.11.0` live (`c9532c1b-1f56-4a59-9537-419ea18caf83`); `/health` returned `{"ok":true,"service":"repotracker-worker"}`.
  - Release commit `8520208` pushed to `main`; CI run `50377979467` published signed release `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.11.0` (`RepoTracker_1.11.0_x64-setup.exe`, `.sig`, `latest.json`).
  - Colt-Shine (`39` repos) and Pendragon (`28` repos; built via `git archive` + `scp` + `--offline` while `github.com:443` was unreachable) both verified online at `app=1.11.0`; Pendragon `pull-safe` dry-run found `12` safe and skipped `6` non-safe behind repos. See [HANDOFF.md](file:///C:/Github/RepoTracker/tasks/HANDOFF.md).

## Lessons Learned / Gotchas
- **Clap `Args` struct edits can duplicate if a trailing field comment repeats**: In `crates/repotracker-cli/src/main.rs`, both `ScanArgs` and `ReviewPullArgs` end with `safe_directory`; include the struct name or surrounding lines in edit targets.
- **Avoid borrowing across field moves inside Rust struct literals**: Format summary strings (`let message = format!(...)`) before moving `outcome.target_sha` and `outcome.target_ref` into `BatchPullItemResult`.
- **Drawer header wrapping at 440px width**: Putting `Pull Safety`, a long verdict badge (`Blocked: local file collision`), and `Fetch & Recheck` in one flex row causes text wrapping; stack the verdict badge on a clean second row with `whitespace-nowrap`.
- **Offline Pendragon builds when GitHub is unreachable**: `git archive --format=tar.gz HEAD` -> `scp` -> `cargo build --release --offline -p repotracker-cli` builds cleanly in ~20s using cached crates whenever no new dependencies were added.
