# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (Checkpoint 3: `v1.9.0` Live Across All Targets)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Branch:** `main` (clean working tree)

---

## 1. Current Deployed Baseline (Live Production)

- **Desktop App Release:** Signed NSIS release **`v1.9.0`** published at `https://github.com/wellforce-brandon/RepoTracker/releases/tag/v1.9.0` (CI run `50349078022`, assets `RepoTracker_1.9.0_x64-setup.exe`, `.sig`, and `latest.json` with `"version": "1.9.0"`). Includes Connected **Machines** tab, self-service Pairing Codes, `PairMachineForm` in onboarding wizard and Settings, `skip_sync_hours` launch skip, parallel local scan, and `ActivityBar`.
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (running **`1.9.0`**, Version ID `770294fc-cc9d-40dd-b3f7-3f34e57d757d`, `/health` ok)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), migrations `0001_initial.sql` and `0002_machine_enrollment.sql` both applied remotely (`machine_tokens` and `pairing_codes` tables verified)
- **Wellforce MCP Hub:** Connected to custom server `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, `Full access` mode while server enforces tool annotations). Now exposes all **18 MCP tools** (`12` read-only + `6` write/admin/config) and workflow skill `skills/manage-machines.md`.
- **Connected CLIs (Both Verified Online at `1.9.0`):**
  - **Colt-Shine (Windows):** `C:\Github\RepoTracker\target\release\repotracker.exe` (`1.9.0`), `39` repos (`auth=env_secret`, `tokens=1`), scheduled via Task Scheduler `RepoTrackerScan` (30m), bearer token in Windows Credential Manager (`RepoTracker` / `worker_token`).
  - **Pendragon (Linux, `ssh pendragon`):** `~/.local/bin/repotracker` (`1.9.0`), `28` repos (`auth=env_secret`, `tokens=1`), scheduled via systemd user timer `repotracker-scan.timer` (30m), bearer token in `~/.config/repotracker/token.env` (`chmod 600`).

---

## 2. Active Product Principles & Guardrails

1. **Full MCP Parity:** Every app/Worker capability shares `worker/src/enrollment.ts` and is exposed identically through REST (`/v1/*`) and MCP (`/mcp`).
2. **Always-Visible Background Feedback:** Any background task shows live animation (`ActivityBar`, header spinner pill, `SyncScreen` progress bar).
3. **One-Time Pairing Codes & Secret Safety:**
   - Format `RT-XXXX-XXXX-XXXX` (60-bit entropy, normalized case-insensitively stripping spaces/hyphens).
   - Only SHA-256 hashes (`code_hash`, `token_hash`) live in D1; `list_pairing_codes` returns only public `code_id` (`pair_xxxxxxxx`) and masked `code_hint` (`RT-XX**`).
   - Redeemed tokens (`rtk_...`) are stored directly into Windows Credential Manager or `~/.config/repotracker/token.env` (`0600`) by Rust and are NEVER sent to JS or printed to stdout.
4. **Hard Operational Guardrails:**
   - Ask Brandon first before running `wrangler deploy`, remote D1 writes/migrations, `wrangler secret put`, `git commit`, `git push`, or Pendragon writes.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort if Wellforce appears.
   - Never push a manual release tag (`.github/workflows/release.yml` tags automatically from `src-tauri/tauri.conf.json` on push to `main`).
   - Keep files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons (`@tabler/icons-react`) only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Ready Next Capabilities & Enrollment Flow

- **Pair a new Windows machine:** Upgrade/install RepoTracker -> Setup Wizard `Worker Sync` (or **Settings -> Worker Sync -> Pair with a Pairing Code**) -> enter `https://repotracker.repotracker-worker.workers.dev` and the one-time code created in **Machines -> Add Machine** or by Claude via `create_pairing_code`.
- **Pair a new Linux machine:** Install `repotracker` CLI -> run `repotracker pair https://repotracker.repotracker-worker.workers.dev RT-XXXX-XXXX-XXXX` -> `repotracker scan --push`.
- **Pause & resume convention:** Whenever completing future feature milestones or switching AI tools, refresh this `tasks/HANDOFF.md` file with updated live versions, commits, and next steps before handing off.

---

## 4. Key Gotchas & Quick Reference

- **Pendragon uses `fish` shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **Wrangler D1 non-interactive migrations:** Use `-y` (`--force`), not `--yes`.
- **`.gitignore` rule on Windows:** Never add `Icon?` (ignores `src-tauri/icons/` on case-insensitive Windows Git).
- **Quick local test suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
