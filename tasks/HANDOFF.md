# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (v1.11.0 Shipped & Verified)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (`8520208`, clean working tree once this handoff commit lands)

---

## 1. Current Deployed Baseline (Live Production at `v1.11.0`)

- **Desktop App Release:** Signed NSIS release **`v1.11.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.11.0` (CI run `50377979467`, assets `RepoTracker_1.11.0_x64-setup.exe`, `.sig`, and `latest.json`). Installed Windows builds update in-place via **Settings -> Updates -> Update Now**.
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.11.0`**, Version ID `c9532c1b-1f56-4a59-9537-419ea18caf83`, `/health` HTTP `200`)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` applied.
- **Wellforce MCP Hub:** Connected to `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, 19 tools including `review_pull_safety`).
- **Connected CLIs (Both Verified Online at `1.11.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.11.0`), `39` repos (`dirty=15`, `auth=env_secret`, `tokens=1`), scheduled via Task Scheduler `RepoTrackerScan` (30m).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.11.0`), `28` repos (`dirty=10`, `auth=env_secret`, `tokens=1`), scheduled via systemd user timer `repotracker-scan.timer` (30m). Built offline via `git archive` + `scp` + `cargo build --release --offline` while `github.com:443` was unreachable from Pendragon (`workers.dev` remained `HTTP/2 200`).

---

## 2. Active Product Principles & Guardrails

1. **Batch Safe Fast-Forward Invariant:** Batch pull (`batch_safe_fast_forward_repos` and `repotracker pull-safe --apply`) re-checks each repo immediately and runs strict `--ff-only <resolved_sha>` ONLY when `SafeFastForward && safe_to_ff && ahead == 0 && behind > 0 && zero overlaps && zero conflicts`. It never stashes, resets, cleans, or touches remote machines.
2. **Always-Visible Background Feedback:** Long-running batch pulls emit `"pull_safety:batch_progress"` to drive both the in-view progress bar (`PullReviewBatchBar`) and the header `ActivityBar`.
3. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 commands, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep source files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Summary of Completed Releases

- **`v1.8.1` (`76e0d98`, `4c1653c`):** Windows `.gitignore` `Icon?` fix, `repotracker token hash`, `scripts/rotate-token.ps1`, chunked D1 retention, `StepWorker`.
- **`v1.8.2` (`636bc69`):** Launch recent-sync skip (`skip_sync_hours`), parallel directory scans, `ActivityBar`, `SyncScreen` progress animations.
- **`v1.9.0` (`0112022`, `63c41e9`):** D1 `0002_machine_enrollment.sql`, **Machines** tab, `RT-XXXX-XXXX-XXXX` pairing codes, CLI `pair`/`machines`, 18-tool MCP parity.
- **`v1.10.0` (`ee1b617`, CI `50359353998`, Worker `52cd8c85-b57c-4c17-9a4e-ceb48da06abd`):** Read-only Pull Safety analyzer (`repotracker review-pull`), Worker `GET /v1/pull-safety` + 19th MCP tool `review_pull_safety`, Desktop Drawer `PullSafetyPanel` with safe local **Fast-Forward** and **Safety Stash & Fast-Forward**.
- **`v1.11.0` (`8520208`, CI `50377979467`, Worker `c9532c1b-1f56-4a59-9537-419ea18caf83`):** Cross-machine **Pull Review** batch view (`PullReviewView`, `PullReviewBatchBar`, `PullReviewRow`), live `pull_safety:batch_progress` bar, dry-run-by-default `repotracker pull-safe` CLI (`--apply` for safe fast-forwards), and `PullSafetyPanel` 2-row unwrapped header polish. Both Colt-Shine (`9` safe, `8` skipped in dry-run) and Pendragon (`12` safe, `6` skipped in dry-run) verified live at `1.11.0`.

---

## 4. Key Gotchas & Quick Reference

- **Pendragon uses `fish` shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **Pendragon offline CLI deploy fallback:** When `github.com:443` is unreachable from Pendragon and no new Cargo crates were added, run `git archive --format=tar.gz HEAD` -> `scp` -> `cargo build --release --offline -p repotracker-cli` in `/tmp/repotracker-build` -> atomic install to `~/.local/bin/repotracker` -> delete `/tmp/repotracker-build`.
- **Quick local verification suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test && pnpm --dir worker run check-bundle`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test && pnpm run build`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
