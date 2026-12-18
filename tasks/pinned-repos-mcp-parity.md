# RepoTracker v1.14.0 Plan: Synced Pinned Repos & Full MCP `pinned_only` Parity

## Goal
Keep pinned/favorite repositories synchronized across the Desktop App, CLI, Cloudflare D1, and Claude MCP, and expose `pinned_only: true` filtering (plus `pinned: boolean` flags and pinned-first sorting) across every repo, radar, pull-safety, and remote-action MCP tool.

## Architecture
1. **D1 Table (`worker/migrations/0004_pinned_repos.sql`):**
   - `pinned_repos (repo_key TEXT PRIMARY KEY, pinned_at INTEGER NOT NULL, pinned_by TEXT NOT NULL)` with descending `pinned_at` index.
   - REST endpoints: `GET /v1/pins`, `POST /v1/pins`, `DELETE /v1/pins`.
   - Desktop app `usePinnedRepos` reconciles `localStorage` + SQLite `pinned_repos` with D1 on launch and syncs toggles optimistically in the background.
2. **MCP Parity (27 Tools Total):**
   - 3 new MCP tools: `list_pinned_repos` (read-only), `pin_repo` (write), `unpin_repo` (write).
   - `pinned_only: optBool()` on 9 existing tools: `get_overview`, `list_attention`, `list_repos`, `list_worktrees`, `list_stashes`, `compare_machines`, `list_prs`, `review_pull_safety`, and `request_remote_pull_safe` (refuses cleanly with `no_pinned_repos` when `pinned_only: true` and no repos are pinned).
   - `pinned: boolean` included on returned items across `list_repos`, `get_repo`, `list_attention`, `compare_machines`, `list_prs`, and `review_pull_safety`, with pinned items sorted first where applicable.
   - Note: Worker snapshots already exclude uncloned GitHub-only rows.

## Milestones
### Milestone 1: Local Implementation & Verification (Local Only)
- D1 migration `0004_pinned_repos.sql`, `worker/src/pins.ts`, `worker/src/pins_routes.ts`, `worker/src/mcp_pin_tools.ts`, and `pinned_only` across all 9 MCP tools + REST read routes.
- Worker tests (`worker/test/pins.test.ts`, expanded `worker/test/mcp.test.ts`).
- Rust core `worker_pins.rs`, CLI `repotracker pins list|add|remove`, Tauri commands `worker_pins.rs`, frontend `src/lib/tauri-pins.ts` + Worker sync in `usePinnedRepos.ts`.
- Version bump to `1.14.0` / `1.14.0.0`, docs & skills updates, full Rust + Worker + Frontend verification gates.

### Milestone 2: Ship (Requires Brandon's Approval)
- Verify personal Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`), apply remote D1 migration `0004_pinned_repos.sql`, deploy Worker `1.14.0`, and check `/health`.
- Commit and push `v1.14.0` to `origin/main` for signed Windows NSIS release `v1.14.0`.
- Rebuild and install `repotracker 1.14.0` on Colt-Shine and Pendragon (offline `git archive` build on Pendragon).
- Verify live `pin_repo`, `list_pinned_repos`, `pinned_only: true`, and `unpin_repo` on `/v1/pins` and `/mcp`.

## Progress Checkpoints
- Plan created: 2026-12-18 (Milestone 1 started).
- Milestone 1 Checkpoint 1 complete (local only, uncommitted on `HEAD 33c963a`):
  - **Worker & D1:** `worker/migrations/0004_pinned_repos.sql`, `worker/src/pins.ts`, `worker/src/pins_routes.ts` (`GET/POST/DELETE /v1/pins`), `worker/src/mcp_pin_tools.ts` (`list_pinned_repos`, `pin_repo`, `unpin_repo`; **27** MCP tools total), and `pinned_only: optBool()` plus `pinned` flag and pinned-first ordering across all 9 query/action MCP tools (`get_overview`, `list_attention`, `list_repos`, `list_worktrees`, `list_stashes`, `compare_machines`, `list_prs`, `review_pull_safety`, `request_remote_pull_safe`). `request_remote_pull_safe` refuses cleanly with `no_pinned_repos` when `pinned_only: true` and nothing is pinned.
  - **Rust, CLI, Tauri, & Frontend:** `crates/repotracker-core/src/worker_pins.rs`, `crates/repotracker-cli/src/pins_commands.rs` (`repotracker pins list|add|remove`), `src-tauri/src/commands/worker_pins.rs` (`worker_list_pinned_repos`, `worker_pin_repos`, `worker_unpin_repos`), `src/lib/tauri-pins.ts`, and Worker D1 sync in `src/hooks/usePinnedRepos.ts` (reconciles `localStorage`, SQLite, and D1 on launch and syncs toggles optimistically).
  - **Versions & Docs:** Bumped to `1.14.0` / `1.14.0.0` across workspace crates (`Cargo.toml`, `Cargo.lock`), `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, and `worker/test/mcp.test.ts`; updated `CHANGELOG.md`, `README.md`, `skills/review-pull-safety.md`, `skills/repo-radar/SKILL.md`, and `skills/cross-machine-check/SKILL.md`.
  - **Verification Gates Passed:**
    - Rust: `cargo check --offline -p repotracker-cli`, `cargo test --workspace --all-targets` (`29` passed, `0` failed), `cargo clippy --workspace --all-targets -- -D warnings` (`0` warnings).
    - Worker: `tsc --noEmit` clean, `vitest run` (`6` files, `23` tests passed), `wrangler deploy --dry-run` ok (`1516.20 KiB / gzip: 271.26 KiB`; `worker/dist` removed).
    - Frontend & Lint: Biome `--error-on-warnings` clean across all 15 touched JS/TS/TSX files (fixed `noUselessTernary` info in `worker/src/mcp_pull_safety.ts:201` and re-verified), `tsc --noEmit` clean, root Vitest (`17` files, `58` tests passed), `tsc -b && vite build` ok (`dist/assets/index-BniaC1-X.js 582.44 kB`; `tsconfig.tsbuildinfo` removed).
    - Size & prose checks: all 15 created/modified source files under `500` lines; zero em dashes in updated docs.
  - **Awaiting:** Brandon's approval to start Milestone 2 (Ship).
- Milestone 2 Ship Checkpoint complete (2026-12-18, live in production):
  - **D1 & Worker:** Verified personal Cloudflare account (`rememberdafuture@gmail.com`, `4d6f253ea9728a32ddb670e8289f7e2b`), applied remote D1 migration `0004_pinned_repos.sql` (`3` commands, `1.10ms`), deployed Worker `1.14.0` (Version ID `d64b17a1-c1da-4977-afe6-f15f5c82a2cb`), verified `/health` (`{"ok":true,"service":"repotracker-worker"}`) and unauthenticated `POST /mcp` (`401`).
  - **Desktop Release:** Commit `17c8b69` pushed to `main`; CI run `50397040073` (`completed` / `success`) published signed release `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.14.0` (`RepoTracker_1.14.0_x64-setup.exe`, `.sig`, `latest.json`).
  - **CLIs & Snapshots:** Rebuilt and installed `repotracker 1.14.0` on both machines. Colt-Shine snapshot `ebff25ab-c10d-4b94-b74b-9de7f6288124` (`repos=39`, `dirty=15`, `agent=offline`). Pendragon offline build (`21.89s`), `repotracker-agent.service` restarted (`active`, `agent=ready`), snapshot `ba095128-b5fc-49b5-bda8-eb2103a33633` (`repos=28`, `dirty=10`).
  - **Live Pin Sync & `pinned_only` Verification:** Initial state `count: 0`. Pinned `github.com/wellforce-brandon/repotracker` via Colt-Shine CLI (`POST /v1/pins`); confirmed visible on Pendragon (`GET /v1/pins`, `pinned_by: machine:colt-shine`, `pinned_at: 1797631210`). Verified `/v1/repos?pinned_only=true` (`repos: 1`, `all_pinned=True`), `/v1/attention?pinned_only=true` (`items: 0`, `all_pinned=True`), and `/v1/pull-safety?pinned_only=true` (`items: 0`, `summary.total: 0`, `all_pinned=True`). Removed test pin and confirmed restored `count: 0`.
  - **MCP Hub:** All `27` MCP tools live on `https://repotracker.repotracker-worker.workers.dev/mcp` for Brandon to verify via `custom:repotracker`.

## Lessons Learned / Gotchas
- `loadPinnedSet` catches SQL errors and returns an empty `Set` so read routes degrade cleanly if a local test DB has not applied `0004_pinned_repos.sql` yet.
- D1 binds numbers as REAL: always cast integer timestamps with `CAST(? AS INTEGER)` on write and parse with `toInt()` on read.
