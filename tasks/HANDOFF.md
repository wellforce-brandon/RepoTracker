# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.12.0 Shipped & Verified; v1.12.1 Milestone 1 Complete & Verified Locally)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`2dacca2`, uncommitted working tree holds `v1.12.1` Milestone 1 Designated Handoff Folder `tasks/handoffs/`, auto-create save action, and Settings input)

---

## 1. Current Deployed Baseline (Live Production at `v1.12.0`)

- **Desktop App Release:** Signed NSIS release **`v1.12.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.12.0` (CI run `50384873683`, assets `RepoTracker_1.12.0_x64-setup.exe`, `.sig`, `latest.json`).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.12.0`**, Version ID `270911cd-e81c-4dc1-9ea2-66d8e6c672bc`, `/health` ok, live `GET /v1/handoff` verified on `tcg`)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied (no new migration needed for `1.12.1`).
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, **20 tools** including `review_pull_safety` and `generate_repo_handoff`).
- **Connected CLIs (Both Verified Online at `1.12.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.12.0`), `39` repos (`dirty=15`).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.12.0`), `28` repos (`dirty=10`, built offline via `git archive` + `scp` + `cargo build --release --offline`).

---

## 2. Active Product Principles & Guardrails

1. **Designated Handoff Folder (`tasks/handoffs/`):** Every AI resolution handoff tells the AI to create the designated folder if missing, consult `CLAUDE.md`/`AGENTS.md`, and save its reconciliation record to `<handoff_dir>/<date>-<slug>-resolution.md`. All runtimes strictly validate `handoff_dir` as a safe relative path (rejecting `..`, `.`, drive letters, control characters, and `.git`).
2. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean; Tabler Icons only; zero em dashes or double hyphens in prose/templates.

---

## 3. Active Work: `v1.12.1` Designated Handoff Folder & Save Button (Paused at Checkpoint 1)

### Uncommitted Changes Ready to Ship (at HEAD `2dacca2`)
- **Rust Core, CLI, & Tauri IPC:**
  - `crates/repotracker-core/src/handoff_fs.rs` (`128` lines), `handoff.rs` (`449` lines), `config.rs`, `lib.rs`
  - `crates/repotracker-core/tests/handoff_integration.rs` (`3` tests) & `scanner_integration.rs`
  - `crates/repotracker-cli/src/main.rs` & `pull_commands.rs` (`--handoff-dir`, `--write`)
  - `src-tauri/src/commands/pull_safety.rs` (`save_repo_handoff_file_cmd`) & `src-tauri/src/lib.rs`
- **Worker & MCP Tool #20:** `worker/src/handoff.ts` (`434` lines), `mcp_tools.ts`, `test/mcp.test.ts`
- **Desktop UI & Settings:** `src/lib/repo-handoff.ts` (`327` lines) & `repo-handoff.test.ts` (`4` tests), `src/types/pull-safety.ts`, `src/lib/tauri.ts`, `src/hooks/useConfig.ts`, `src/hooks/useHandoffDir.ts` (`25` lines), `src/components/settings/GeneralSettings.tsx` (`178` lines), `src/components/dashboard/PullHandoffBar.tsx` (`166` lines)
- **Version Bump (`1.12.1` / `1.12.1.0`) & Docs:** `Cargo.toml`, `Cargo.lock`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, `worker/test/mcp.test.ts`, `skills/review-pull-safety.md`, `CHANGELOG.md`, `README.md`, `tasks/ai-handoff-template.md`

### Verified Local Gates at Checkpoint 1
- **Rust:** `cargo test --workspace --all-targets` passed `28` tests (`0` failed); `cargo clippy --workspace --all-targets -- -D warnings` passed (`0` warnings); live read-only `repotracker handoff --repo C:\Github\BP` emitted `## Handoff Tracking & Designated Folder`.
- **Worker:** `typecheck` passed, `vitest run` (`4` files, `17` tests), Wrangler dry-run `bundle ok` (`1473.75 KiB / gzip 263.20 KiB`).
- **Root Frontend:** Biome `--error-on-warnings` clean, `tsc --noEmit` exit `0`, `vitest run` (`13` files, `46` tests), `tsc -b && vite build` succeeded.

### Next Milestone: Ship `v1.12.1` (Pending Brandon's Approval)
1. Verify personal Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`), deploy Worker `1.12.1`, check `/health`.
2. Commit and push `v1.12.1` to `origin/main` (triggers `.github/workflows/release.yml` signed Windows NSIS release `v1.12.1`).
3. Rebuild and install `repotracker 1.12.1` on Colt-Shine and Pendragon (offline `git archive` + `scp` fallback if `github.com:443` stays unreachable from Pendragon) and push fresh snapshots.
