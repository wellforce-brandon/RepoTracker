# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.10.0 Checkpoint 2: Milestones 1 & 2 Complete & Verified Locally)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`63c41e9`, uncommitted working tree holds complete `v1.10.0` Pull Safety Analyzer + Desktop UI + Safe Local Pull Actions + Version Bump `1.10.0` / `1.10.0.0`)

---

## 1. Current Deployed Baseline (Live Production)

- **Desktop App Release:** Signed NSIS release **`v1.9.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.9.0` (CI run `50349078022`, assets `RepoTracker_1.9.0_x64-setup.exe`, `.sig`, and `latest.json` with `"version": "1.9.0"`).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (currently running **`1.9.0`**, Version ID `770294fc-cc9d-40dd-b3f7-3f34e57d757d`, `/health` ok)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied remotely (no new migration required for `1.10.0`)
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, `Full access` mode). Worker `1.9.0` currently serves 18 tools; deploying `1.10.0` upgrades `/mcp` to **19 tools** adding read-only `review_pull_safety`.
- **Connected CLIs (Currently at `1.9.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.9.0`), scheduled via Task Scheduler `RepoTrackerScan` (30m), bearer token in Windows Credential Manager.
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.9.0`), scheduled via systemd user timer `repotracker-scan.timer` (30m), bearer token in `~/.config/repotracker/token.env` (`chmod 600`).

---

## 2. Active Product Principles & Guardrails

1. **Full MCP Parity:** Every inspection capability in the app/Worker is exposed via MCP (`/mcp`). Remote MCP remains strictly read-only on local working trees; safe git pull actions execute only locally in Tauri (`canActLocally = !repo.isRemote && Boolean(repo.localPath)`).
2. **Always-Visible Background Feedback:** Any background task animates `ActivityBar` beneath `DashboardHeader` (including `Fetch & Recheck` and safe pull execution in `PullSafetyPanel`).
3. **Non-Destructive Local Pull Invariant:** NEVER run `git reset --hard`, `git checkout --`, `git clean`, force pull, or auto-drop/auto-pop stashes. Always re-probe `review_repo_pull_safety` inside the pull action and run `git merge --ff-only <resolved_sha>` on the exact reviewed SHA.
4. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons (`@tabler/icons-react`) only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Active Work: `v1.10.0` Pull Safety Review (Milestones 1 & 2 Complete, Paused at Checkpoint 2)

### Uncommitted Changes Ready to Ship (at HEAD `63c41e9`)
- **Milestone 1 (Read-Only Analyzer, CLI, Schema, Worker & MCP #19):**
  - `crates/repotracker-core/src/schema.rs`, `crates/repotracker-core/src/probe_parse.rs`, `crates/repotracker-core/src/process.rs`, `crates/repotracker-core/src/pull_safety.rs`, `crates/repotracker-core/src/probe.rs`, `schema/snapshot.schema.json`
  - `crates/repotracker-cli/src/main.rs` & `admin_commands.rs` (`repotracker review-pull`)
  - `worker/src/types.ts`, `worker/src/validate.ts`, `worker/src/mcp_pull_safety.ts`, `worker/src/app.ts` (`GET /v1/pull-safety`), `worker/src/mcp_tools.ts` (`review_pull_safety` #19, server version `1.10.0`), `skills/review-pull-safety.md`, `worker/test/mcp.test.ts`
  - Split `getAttentionConfigData` & `updateAttentionConfigData` into `worker/src/attention_config.ts` (`78` lines) so `worker/src/enrollment.ts` stays at `431` lines (`< 500`)
- **Milestone 2 (Safe Local Pull Actions, Tauri IPC, Desktop UI, & Docs):**
  - `crates/repotracker-core/src/pull_actions.rs` (`SafePullOutcome`, `safe_fast_forward_repo`, `safe_stash_and_fast_forward_repo`), `crates/repotracker-core/src/lib.rs`, `crates/repotracker-core/tests/pull_safety_integration.rs` (4 integration tests), `crates/repotracker-core/tests/push_outbox.rs`
  - `src-tauri/src/commands/pull_safety.rs` (`review_repo_pull_safety_cmd`, `safe_fast_forward_repo_cmd`, `safe_stash_and_fast_forward_repo_cmd`), `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs`
  - `src/types/pull-safety.ts`, `src/types/pull-safety.test.ts` (4 tests), `src/types/snapshot.ts`, `src/types/snapshot.test.ts` (5 tests), `src/hooks/useRepos.ts`, `src/lib/tauri.ts`
  - `src/components/dashboard/PullSafetyFileList.tsx` (`82` lines), `src/components/dashboard/PullSafetyActions.tsx` (`124` lines), `src/components/dashboard/PullSafetyPanel.tsx` (`244` lines), `src/components/dashboard/RepoDetailDrawer.tsx` (`278` lines), `src/components/dashboard/DashboardShell.tsx` (`266` lines)
  - Bumped versions to `1.10.0` / `1.10.0.0` in `Cargo.toml`, `Cargo.lock`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`; updated `CHANGELOG.md`, `README.md`, and `tasks/pull-safety-review.md`

### Verified Local Gates at Checkpoint 2
- **Rust:** `cargo test --workspace --all-targets` passed `23` tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 7, `pull_safety_integration`: 4, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy --workspace --all-targets -- -D warnings` passed with `0` warnings.
- **Worker:** `pnpm --dir worker run typecheck`, `vitest run` (`4` files, `17` tests), and `wrangler deploy --dry-run` (`bundle ok`, `1456.37 KiB / gzip 257.97 KiB`) passed.
- **Root Frontend:** Biome `--error-on-warnings` clean across all edited/new TS/TSX files, `pnpm exec tsc --noEmit` exit `0`, `pnpm test` (`11` files, `39` tests passed), and `pnpm run build` (`tsc -b && vite build`) succeeded.
- **Line-Count Audit:** Longest source file is `src-tauri/src/commands/scan.rs` (`473` lines < `500`); edited React components are all `< 300` lines (`PullSafetyPanel.tsx`: 244, `RepoDetailDrawer.tsx`: 278, `DashboardShell.tsx`: 266).

### Next Milestone: Milestone 3 (`v1.10.0` Ship, Pending Brandon's Explicit Approval)
1. Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` in `worker/`, then run `npx wrangler deploy` (no D1 schema migration needed for `1.10.0`) and smoke-check `/health`, `/v1/pull-safety`, and `/mcp` (`19` tools).
2. `git add` staged release files, `git commit` (`v1.10.0`), and `git push origin main` (triggers `.github/workflows/release.yml` signed Windows NSIS release `v1.10.0`).
3. Rebuild `repotracker-cli` release binary (`1.10.0`) on Colt-Shine and via `ssh pendragon 'bash -lc "..."'` on Pendragon, then run `repotracker scan --push` on both machines so Worker D1 receives live `pull_safety` reports.

---

## 4. Key Gotchas & Quick Reference

- **Pendragon uses `fish` shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **`.gitignore` rule on Windows:** Never add `Icon?` (ignores `src-tauri/icons/` on case-insensitive Windows Git).
- **Do not run `cargo` commands concurrently on Windows:** Avoid exe lock collisions on `target\debug\repotracker.exe`.
- **Quick local verification suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test && pnpm --dir worker run check-bundle`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test && pnpm run build`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
