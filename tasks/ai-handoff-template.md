# RepoTracker v1.12.0 Plan: Deterministic "AI handoff to resolve" Clipboard Template

## Goal
Generate a paste-ready, deterministic Markdown handoff brief for any repository that is stuck or requires extra steps (zero LLM API calls, zero working-tree writes), expose a one-click **`AI handoff to resolve`** clipboard button (plus inline preview) in the Repo Drawer and **Pull Review** view, and provide full CLI (`repotracker handoff`) and Worker/MCP (`GET /v1/handoff` + MCP tool #20 `generate_repo_handoff`) parity.

## Milestones

### Milestone 1: Template Engine, Desktop Button, CLI, MCP Tool #20, & Local Verification (Complete & Verified)
- Created `crates/repotracker-core/src/handoff.rs` (`415` lines: `HandoffContext`, `build_repo_handoff_markdown`, verdict playbooks, capped evidence lists, redaction handling, hard safety guardrails, unit test).
- Added `repotracker handoff --repo <PATH> [--fetch] [--redact-subjects] [--safe-directory] [--json]` in `crates/repotracker-cli/src/pull_commands.rs` and `main.rs`.
- Added `worker/src/handoff.ts` (`366` lines: `GET /v1/handoff` + `queryRepoHandoff` with pre-`1.10.0` fallback), registered read-only MCP tool #20 `generate_repo_handoff` in `worker/src/mcp_tools.ts`, and extended `worker/test/mcp.test.ts`.
- Created `src/lib/repo-handoff.ts` (`277` lines) + `src/lib/repo-handoff.test.ts` (`3` tests) and `src/components/dashboard/PullHandoffBar.tsx` (`95` lines: **`AI handoff to resolve`** clipboard button with inline **Preview** toggle in `PullSafetyPanel` and compact row button in `PullReviewRow`).
- Extracted `computeBackgroundActivityLabel` into `src/components/dashboard/ActivityBar.tsx` (`38` lines) so `DashboardShell.tsx` stays at `295` lines (`< 300`).
- Bumped versions to `1.12.0` / `1.12.0.0`, updated `skills/review-pull-safety.md`, `CHANGELOG.md`, and `README.md`.

### Milestone 2: Ship (`v1.12.0`) (Awaiting Brandon's Approval)
- Deploy Worker `1.12.0` (no D1 migration required), commit and push `main` for signed Windows CI release `v1.12.0`, and rebuild/install `repotracker 1.12.0` on Colt-Shine and Pendragon.

## Progress Checkpoints
- **Checkpoint 1 (2026-12-18, Milestone 1 Complete & Verified at HEAD `ed52d4c`, paused before Milestone 2 Ship):**
  - Rust: `cargo test --workspace --all-targets` passed `25` tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 8, `pull_safety_integration`: 5, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy --workspace --all-targets -- -D warnings` passed with `0` warnings.
  - Live read-only sample: `cargo run -q -p repotracker-cli -- handoff --repo C:\Github\BP` produced a complete paste-ready Markdown brief listing all 45 colliding files (capped at 30 with `+15 more`), 10 incoming commits, counts, playbook, and safety guardrails.
  - Worker: `typecheck` passed, `vitest run` (`4` files, `17` tests), Wrangler dry-run `bundle ok` (`1471.06 KiB / gzip 262.36 KiB`).
  - Root frontend: Biome `--error-on-warnings` clean across all 16 modified/created TS/TSX files, `tsc --noEmit` exit `0`, `vitest run` (`13` files, `45` tests), `tsc -b && vite build` succeeded. See [HANDOFF.md](file:///C:/Github/RepoTracker/tasks/HANDOFF.md) to resume at Milestone 2.

## Lessons Learned / Gotchas
- **Deterministic templates across 3 runtimes stay fast and free**: Sharing the identical 5-section Markdown structure, verdict playbooks, redaction markers, and list caps across Rust (`repotracker-core`), TypeScript Worker (`/v1/handoff` + MCP #20), and React frontend (`src/lib/repo-handoff.ts`) ensures instant clipboard copy with zero LLM latency or token cost.
- **Keep `DashboardShell.tsx` under 300 lines by moving pure label helpers**: Extracting `computeBackgroundActivityLabel` to `ActivityBar.tsx` kept `DashboardShell.tsx` at `295` lines while threading `machineName` and `machineOs` into the repo drawer.
