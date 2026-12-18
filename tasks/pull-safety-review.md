# RepoTracker v1.10.0 Plan: Read-Only Pull Safety Review & Safe Local Pull

## Goal
Let Brandon audit any behind or out-of-sync repository before pulling, see exact modified/untracked/incoming/colliding files and merge-tree conflicts without touching `.git` or working trees, ask Claude via MCP (`review_pull_safety`) across all machines, and (in Milestone 2) run non-destructive fast-forward or safety-stash pulls locally on Colt-Shine.

## Milestones

### Milestone 1: Read-Only Pull Safety Analyzer, Schema/CLI, & MCP Parity
- Extend `RepoState` and `schema/snapshot.schema.json` with optional `PullSafetyReport` + `PullSafetyVerdict` (keeping pre-`1.10.0` snapshots valid).
- Extend `ParsedStatus` in `probe_parse.rs` with separated `staged_paths`, `unstaged_paths`, `untracked_paths`, and `conflicted_paths`.
- Build `crates/repotracker-core/src/pull_safety.rs` (`analyze_pull_safety`, `review_repo_pull_safety`, read-only `git diff --name-only -z`, `git log -n 10`, and in-memory `git merge-tree --write-tree --name-only -z`), honoring `redact_subjects` and zero overhead when `behind == 0 && ahead == 0`.
- Wire `pull_safety` into `probe_repo`, add integration tests against real temp git remotes, add CLI `repotracker review-pull`, expose `GET /v1/pull-safety` and MCP tool #19 `review_pull_safety` in the Worker, add `skills/review-pull-safety.md`, verify locally, and pause at Checkpoint 1.

### Milestone 2: Desktop Drawer UI & Optional Safe Local Pull (Complete & Verified)
- Displayed `PullSafetyPanel`, `PullSafetyFileList`, and `PullSafetyActions` inside `RepoDetailDrawer` showing exact local files, incoming files/commits, collision/conflict highlights, `ActivityBar` busy feedback, and non-destructive local-only pull actions (`safe_fast_forward_repo` strictly running `--ff-only`, and `safe_stash_and_fast_forward_repo` saving a labeled `repotracker-pre-pull-<ts>` stash before fast-forwarding) with explicit confirmation.

### Milestone 3: Ship (`v1.10.0`) (Awaiting Brandon's Approval)
- Deploy Worker `1.10.0` (no D1 migration needed), verify `/mcp` tool #19 and `/v1/pull-safety`, commit and push `main` for signed Windows CI release `v1.10.0`, and update Colt-Shine & Pendragon CLIs to `1.10.0`.

## Progress Checkpoints
- **Checkpoint 1 (2026-12-18, Milestone 1 Complete & Verified at HEAD `63c41e9`):**
  - Implemented `PullSafetyVerdict` + `PullSafetyReport` (`schema.rs` & regenerated `schema/snapshot.schema.json`), separated status file lists (`probe_parse.rs`), `pull_safety.rs` (`analyze_pull_safety` + `review_repo_pull_safety` + in-memory `git merge-tree --write-tree`), `probe.rs` integration, real bare-remote temp integration test (`pull_safety_integration.rs`), CLI `repotracker review-pull`, Worker `GET /v1/pull-safety` + MCP #19 tool `review_pull_safety` (`mcp_pull_safety.ts` + conservative `summary_fallback`), and `skills/review-pull-safety.md`.
- **Checkpoint 2 (2026-12-18, Milestone 2 Complete & Verified at HEAD `63c41e9`, paused before Milestone 3 Ship):**
  - Implemented `crates/repotracker-core/src/pull_actions.rs` (`SafePullOutcome`, `safe_fast_forward_repo`, `safe_stash_and_fast_forward_repo`), extended `crates/repotracker-core/tests/pull_safety_integration.rs` (+3 integration tests), and added 3 Tauri commands in `src-tauri/src/commands/pull_safety.rs`.
  - Added `src/types/pull-safety.ts` + `src/types/pull-safety.test.ts`, wired `pullSafety` into `src/types/snapshot.ts`, `src/hooks/useRepos.ts`, `src/lib/tauri.ts`, and `src/types/snapshot.test.ts`, and added `PullSafetyPanel` + `PullSafetyFileList` + `PullSafetyActions` inside `RepoDetailDrawer` + `DashboardShell` `ActivityBar`.
  - Bumped versions to `1.10.0` / `1.10.0.0`, extracted `worker/src/attention_config.ts` (`78` lines) so `worker/src/enrollment.ts` stays at `431` lines (`< 500`), updated `CHANGELOG.md` and `README.md`.
  - Verified locally: Rust (`23` workspace tests + Clippy `0` warnings), Worker (`tsc --noEmit`, `17` tests, Wrangler `bundle ok`), Root (`tsc --noEmit`, `39` Vitest tests, Biome `--error-on-warnings`, Vite build). See [HANDOFF.md](file:///C:/Github/RepoTracker/tasks/HANDOFF.md) to resume at Milestone 3.

## Lessons Learned / Gotchas
- **Full-set collision intersection before truncation**: Compute `overlapping_local_files` across ALL local dirty/untracked paths and ALL incoming changed paths before truncating display lists to 50 items, so a collision in a repo with hundreds of untracked files is never missed.
- **`git merge-tree --write-tree` exit code 1 is informational**: Exit `0` means a clean in-memory merge, exit `1` outputs conflicting filenames before the blank separator line (stdout must be read even on exit `1`), and other exit codes (e.g. older Git or missing merge base) fall back cleanly.
- **Exact-SHA fast-forward (`--ff-only <target_sha>`) eliminates TOCTOU races**: Re-probing `review_repo_pull_safety` inside the pull action and merging the exact resolved commit SHA prevents a concurrent background fetch from sneaking in unreviewed changes between analysis and merge.
- **Windows `core.autocrlf=true` in temp git integration tests**: Checked-out text files on Windows convert `\n` to `\r\n`, so normalize line endings when asserting file contents after `git merge` or `git checkout`.
