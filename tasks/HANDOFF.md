# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.12.0 Checkpoint 1: Milestone 1 Complete & Verified Locally)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`ed52d4c`, uncommitted working tree holds `v1.12.0` Milestone 1 Deterministic "AI handoff to resolve" template across Rust CLI, Worker/MCP #20, and Desktop UI)

---

## 1. Current Deployed Baseline (Live Production at `v1.11.0`)

- **Desktop App Release:** Signed NSIS release **`v1.11.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.11.0` (CI run `50377979467`).
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.11.0`**, Version ID `c9532c1b-1f56-4a59-9537-419ea18caf83`, `/health` ok)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied (no new migration needed for `1.12.0`).
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, 19 live tools; deploying `1.12.0` upgrades to **20 tools** adding read-only `generate_repo_handoff`).
- **Connected CLIs (Both Verified Online at `1.11.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.11.0`), `39` repos.
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.11.0`), `28` repos.

---

## 2. Active Product Principles & Guardrails

1. **Zero-LLM Deterministic Handoffs:** `AI handoff to resolve` formats RepoTracker's existing snapshot evidence directly into a paste-ready Markdown brief with verdict-specific safe playbooks, capped lists, subject redaction (`(subject redacted)`), and hard read-only-first guardrails.
2. **Full MCP Parity:** Every inspection capability in the app is exposed via MCP (`/mcp`). Tool #20 `generate_repo_handoff` returns the exact same template structure via `/mcp` and `GET /v1/handoff`.
3. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Active Work: `v1.12.0` "AI handoff to resolve" Template (Milestone 1 Complete, Paused at Checkpoint 1)

### Uncommitted Changes Ready to Ship (at HEAD `ed52d4c`)
- **Plan & Docs:** `tasks/ai-handoff-template.md`, `skills/review-pull-safety.md`, `CHANGELOG.md` (`1.12.0.0`), `README.md`
- **Rust Core & CLI:**
  - `crates/repotracker-core/src/handoff.rs` (`415` lines) & `crates/repotracker-core/src/lib.rs`
  - `crates/repotracker-cli/src/main.rs` & `pull_commands.rs` (`repotracker handoff --repo <PATH>`)
- **Worker REST & 20-Tool MCP:**
  - `worker/src/handoff.ts` (`366` lines), `worker/src/app.ts` (`GET /v1/handoff`), `worker/src/mcp_tools.ts` (`generate_repo_handoff` #20), `worker/test/mcp.test.ts`
- **Desktop UI:**
  - `src/lib/repo-handoff.ts` (`277` lines) & `src/lib/repo-handoff.test.ts` (`3` tests)
  - `src/components/dashboard/PullHandoffBar.tsx` (`95` lines), `PullSafetyPanel.tsx` (`267` lines), `RepoDetailDrawer.tsx` (`285` lines), `PullReviewRow.tsx` (`125` lines)
  - `src/components/dashboard/ActivityBar.tsx` (`38` lines), `DashboardShell.tsx` (`295` lines), `src/types/compare.ts`, `src/types/pull-review.ts`, `src/App.tsx`
- **Version Bump (`1.12.0` / `1.12.0.0`):** `Cargo.toml`, `Cargo.lock`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, `worker/src/enrollment.ts`, `worker/test/mcp.test.ts`

### Verified Local Gates at Checkpoint 1
- **Rust:** `cargo test --workspace --all-targets` passed `25` tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 8, `pull_safety_integration`: 5, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy --workspace --all-targets -- -D warnings` passed with `0` warnings.
- **Live sample:** `cargo run -q -p repotracker-cli -- handoff --repo C:\Github\BP` generated the full structured Markdown brief cleanly.
- **Worker:** `typecheck` passed, `vitest run` (`4` files, `17` tests), Wrangler dry-run `bundle ok` (`1471.06 KiB / gzip 262.36 KiB`).
- **Root Frontend:** Biome `--error-on-warnings` clean, `tsc --noEmit` exit `0`, `vitest run` (`13` files, `45` tests), `tsc -b && vite build` succeeded.

### Next Milestone: Milestone 2 (`v1.12.0` Ship, Pending Brandon's Explicit Approval)
1. Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami`, deploy Worker `1.12.0` (no D1 migration needed), and verify `/health` + `/v1/handoff`.
2. Commit and push `v1.12.0` to `origin/main` (triggers `.github/workflows/release.yml` signed Windows NSIS release `v1.12.0`).
3. Rebuild and install `repotracker 1.12.0` on Colt-Shine and Pendragon (`git archive` + `scp` + `--offline` if `github.com:443` is unreachable from Pendragon), then run `scan --push` on both hosts.

---

## 4. Key Gotchas & Quick Reference

- **Pendragon uses `fish` shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **Pendragon offline CLI deploy fallback:** When `github.com:443` is unreachable and no new Cargo crates were added, use `git archive --format=tar.gz HEAD` -> `scp` -> `cargo build --release --offline -p repotracker-cli`.
- **Quick local verification suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test && pnpm --dir worker run check-bundle`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test && pnpm run build`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
