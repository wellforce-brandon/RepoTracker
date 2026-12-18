# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.11.0 Checkpoint 1: Milestone 1 Complete & Verified Locally)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`21eec77`, uncommitted working tree holds `v1.11.0` Milestone 1 Batch Pull Safety Review View, `repotracker pull-safe` CLI, `PullSafetyPanel` header polish, and `1.11.0` / `1.11.0.0` version bump)

---

## 1. Current Deployed Baseline (Live Production at `v1.10.0`)

- **Desktop App Release:** Signed NSIS release **`v1.10.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.10.0` (CI run `50359353998`, verified live by Brandon on Colt-Shine).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.10.0`**, Version ID `52cd8c85-b57c-4c17-9a4e-ceb48da06abd`, `/health` ok, `/v1/pull-safety` verified)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied (no new migration needed for `1.11.0`).
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, 19 tools).
- **Connected CLIs (Both Verified Online at `1.10.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.10.0`), `39` repos.
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.10.0`), `28` repos.

---

## 2. Active Product Principles & Guardrails

1. **Batch Safe Fast-Forward Invariant:** Batch pull (`batch_safe_fast_forward_repos` and `repotracker pull-safe --apply`) MUST re-check each repo immediately and run strict `--ff-only <resolved_sha>` ONLY when `SafeFastForward && safe_to_ff && ahead == 0 && behind > 0 && zero overlaps && zero conflicts`. It never stashes, resets, cleans, or touches remote machines.
2. **Always-Visible Background Feedback:** Long-running batch pulls emit `"pull_safety:batch_progress"` to drive both the in-view progress bar (`PullReviewBatchBar`) and the header `ActivityBar`.
3. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Active Work: `v1.11.0` Batch Pull Safety Review (Milestone 1 Complete, Paused at Checkpoint 1)

### Uncommitted Changes Ready to Ship (at HEAD `21eec77`)
- **Plan & Docs:** `tasks/batch-pull-safety.md`, `skills/review-pull-safety.md`, `CHANGELOG.md` (`1.11.0.0`), `README.md`
- **Rust Core, CLI, & Tauri IPC:**
  - `crates/repotracker-core/src/pull_actions.rs` (`328` lines: `BatchPullItemResult`, `BatchSafePullSummary`, `process_single_batch_ff_repo`, `batch_safe_fast_forward_repos`)
  - `crates/repotracker-core/tests/pull_safety_integration.rs` (5 integration tests including 3-repo batch safety test)
  - `crates/repotracker-cli/src/pull_commands.rs` (`174` lines) & `crates/repotracker-cli/src/main.rs` (`repotracker pull-safe`)
  - `src-tauri/src/commands/pull_safety.rs` (`BatchPullProgressPayload`, `batch_safe_fast_forward_repos_cmd`) & `src-tauri/src/lib.rs`
- **Frontend Types, Pull Review View, & Header Polish:**
  - `src/types/pull-safety.ts` & `pull-safety.test.ts` (5 tests; added `BatchPullItemResult`, `BatchSafePullSummary`, `BatchPullProgressPayload`, `isBatchSafePullSummary`)
  - `src/types/pull-review.ts` (`203` lines) & `pull-review.test.ts` (2 tests)
  - `src/lib/tauri.ts` (`batchSafeFastForwardRepos`), `src/hooks/useMachineSnapshots.ts` (`refreshLocalSnapshot({ fetch })`)
  - `src/components/dashboard/PullReviewRow.tsx` (`115` lines), `PullReviewBatchBar.tsx` (`172` lines), `PullReviewView.tsx` (`295` lines)
  - `src/components/dashboard/PullSafetyPanel.tsx` (`246` lines; unwrapped 2-row header fix)
  - `src/components/dashboard/DashboardSidebar.tsx` (`138` lines), `DashboardHeader.tsx` (`244` lines), `DashboardShell.tsx` (`298` lines), `src/App.tsx`
- **Version Bump (`1.11.0` / `1.11.0.0`):** `Cargo.toml`, `Cargo.lock`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, `worker/test/mcp.test.ts`

### Verified Local Gates at Checkpoint 1
- **Rust:** `cargo test --workspace --all-targets` passed `24` tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 7, `pull_safety_integration`: 5, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy --workspace --all-targets -- -D warnings` passed with `0` warnings.
- **Live dry-run:** `cargo run -q -p repotracker-cli -- pull-safe --json` found `9` clean fast-forwardable repos and safely skipped `8` blocked/dirty/diverged repos on Colt-Shine.
- **Worker:** `typecheck` passed, `vitest run` (`4` files, `17` tests), Wrangler dry-run `bundle ok` (`1456.37 KiB / gzip 257.97 KiB`).
- **Root Frontend:** Biome `--error-on-warnings` clean, `tsc --noEmit` exit `0`, `vitest run` (`12` files, `42` tests), `tsc -b && vite build` succeeded.

### Next Milestone: Milestone 2 (`v1.11.0` Ship, Pending Brandon's Explicit Approval)
1. Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami`, deploy Worker `1.11.0`, and verify `/health`.
2. Commit and push `v1.11.0` to `origin/main` (triggers `.github/workflows/release.yml` signed Windows NSIS release `v1.11.0`).
3. Rebuild and install `repotracker 1.11.0` on Colt-Shine and Pendragon (`/tmp/repotracker-build`), then run `scan --push` on both hosts.

---

## 4. Key Gotchas & Quick Reference

- **Pendragon uses `fish` shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **Pendragon builds in `/tmp/repotracker-build`:** Clone shallow `main`, build `--release -p repotracker-cli`, install atomically to `~/.local/bin/repotracker`, remove `/tmp/repotracker-build`.
- **Quick local verification suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test && pnpm --dir worker run check-bundle`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test && pnpm run build`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
