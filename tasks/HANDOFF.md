# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.10.0 Shipped & Verified)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`ee1b617`, clean working tree once this handoff commit lands)

---

## 1. Current Deployed Baseline (Live Production at `v1.10.0`)

- **Desktop App Release:** Signed NSIS release **`v1.10.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.10.0` (CI run `50359353998`, assets `RepoTracker_1.10.0_x64-setup.exe`, `.sig`, and `latest.json`). Installed Windows builds receive `v1.10.0` in-place via Settings **Update Now**.
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.10.0`**, Version ID `52cd8c85-b57c-4c17-9a4e-ceb48da06abd`, `/health` HTTP `200`, live `/v1/pull-safety?only_behind=1` verified returning `analysis_depth: "full"`)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied cleanly.
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, `Full access` mode). Now serves **19 MCP tools** (`13` read-only + `6` write/admin/config), adding `review_pull_safety` (#19) plus skill `skills/review-pull-safety.md`.
- **Connected CLIs (Both Verified Online at `1.10.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.10.0`), `39` repos (`dirty=15`, `auth=env_secret`, `tokens=1`), scheduled via Task Scheduler `RepoTrackerScan` (30m), bearer token in Windows Credential Manager.
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.10.0`), `28` repos (`dirty=10`, `auth=env_secret`, `tokens=1`), scheduled via systemd user timer `repotracker-scan.timer` (30m), bearer token in `~/.config/repotracker/token.env` (`chmod 600`).

---

## 2. Active Product Principles & Guardrails

1. **Full MCP Parity:** Every inspection capability in the app/Worker is exposed via MCP (`/mcp`). Remote MCP remains strictly read-only on local working trees; safe git pull actions execute only locally in Tauri (`canActLocally = !repo.isRemote && Boolean(repo.localPath)`).
2. **Always-Visible Background Feedback:** Any background task animates `ActivityBar` beneath `DashboardHeader` (including `Fetch & Recheck` and safe pull execution in `PullSafetyPanel`).
3. **Non-Destructive Local Pull Invariant:** NEVER run `git reset --hard`, `git checkout --`, `git clean`, force pull, or auto-drop/auto-pop stashes. Always re-probe `review_repo_pull_safety` inside the pull action and run `git merge --ff-only <resolved_sha>` on the exact reviewed SHA.
4. **One-Time Pairing Codes & Secret Safety:** Format `RT-XXXX-XXXX-XXXX` (60-bit entropy, SHA-256 hashed in D1 `pairing_codes` and `machine_tokens`). Redeemed tokens are written directly to Windows Credential Manager or `~/.config/repotracker/token.env` (`0600`) and NEVER logged or returned to JS.
5. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons (`@tabler/icons-react`) only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Summary of Completed Releases

- **`v1.8.1` (`76e0d98`, `4c1653c`):** Fixed `.gitignore` `Icon?` on Windows, added `repotracker token hash`, `scripts/rotate-token.ps1`, chunked D1 retention, and `StepWorker`.
- **`v1.8.2` (`636bc69`):** Launch recent-sync skip (`skip_sync_hours` default 3h), parallelized directory scans (`8` concurrent tasks), `ActivityBar` and `SyncScreen` progress animations.
- **`v1.9.0` (`0112022`, `63c41e9`):** D1 `0002_machine_enrollment.sql`, dedicated **Machines** tab (`MachinesView`, `AddMachineModal`, `PairMachineForm`), `RT-XXXX-XXXX-XXXX` pairing codes, CLI `pair`/`machines`, and 18-tool MCP parity.
- **`v1.10.0` (`ee1b617`, CI `50359353998`, Worker `52cd8c85-b57c-4c17-9a4e-ceb48da06abd`):** Read-only Pull Safety analyzer (`repotracker review-pull`, in-memory `git merge-tree`, full-set collision check, `redact_subjects`), Worker `GET /v1/pull-safety` + 19th MCP tool `review_pull_safety` + `skills/review-pull-safety.md`, Desktop Drawer `PullSafetyPanel` with non-destructive local **Fast-Forward** and **Safety Stash & Fast-Forward** (`repotracker-pre-pull-<ts>`), and live CLI rollouts to Colt-Shine & Pendragon.

---

## 4. Key Gotchas & Quick Reference

- **Pendragon uses `fish` shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **Pendragon builds in `/tmp/repotracker-build`:** Pendragon has no clone inside `~/Repos` so `~/Repos` stays dedicated to Brandon's active work; clone into `/tmp/repotracker-build`, build `--release -p repotracker-cli`, install atomically to `~/.local/bin/repotracker`, and clean `/tmp/repotracker-build`.
- **Exact-SHA fast-forward prevents TOCTOU:** `safe_fast_forward_repo` and `safe_stash_and_fast_forward_repo` re-run `review_repo_pull_safety` immediately before acting and pass `--ff-only <resolved_sha>` rather than an unpinned branch ref.
- **`.gitignore` rule on Windows:** Never add `Icon?` (ignores `src-tauri/icons/` on case-insensitive Windows Git).
- **Quick local verification suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test && pnpm --dir worker run check-bundle`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test && pnpm run build`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
