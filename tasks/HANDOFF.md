# RepoTracker AI Handoff Checkpoint

**Updated:** 2026-12-18 (Checkpoint 2: Phase A Complete & Verified)
**Repo:** `C:\Github\RepoTracker` (`wellforce-brandon/RepoTracker`)
**Git HEAD:** `636bc69` (`main`: all `v1.9.0` Phase A changes live cleanly in the uncommitted working tree, awaiting Brandon's approval for Phase B)

---

## 1. Current Deployed Baseline (Live Production)

- **Desktop App (Colt-Shine, Windows):** Signed NSIS release **`v1.8.2`** on GitHub Releases (`RepoTracker_1.8.2_x64-setup.exe` + `.sig` + `latest.json`), featuring launch recent-sync skipping (`skip_sync_hours`, default 3h), parallel `JoinSet` local scans (no 3s delay), and `ActivityBar`.
- **Cloudflare Worker & D1 (Personal Account ONLY):**
  - Account email: `rememberdafuture@gmail.com`
  - Account ID: `4d6f253ea9728a32ddb670e8289f7e2b` (pinned in `worker/wrangler.toml`; NEVER touch Wellforce company Cloudflare)
  - Live Worker URL: `https://repotracker.repotracker-worker.workers.dev` (currently running Worker `1.8.1`, version ID `2cfeccf6-44e4-41a1-9653-81581cd2c445`)
  - D1 database: `repotracker` (`ddc912d3-0a10-4814-babc-6c39c63e0032`), currently on migration `0001_initial.sql` (`0002_machine_enrollment.sql` is NOT applied remotely yet)
- **Wellforce MCP Hub:** Connected to custom server `custom:repotracker` (`https://repotracker.repotracker-worker.workers.dev/mcp`, Bearer auth `MCP_TOKEN_HASH`, `Full access` mode while server enforces annotations).
- **Connected CLIs:**
  - Colt-Shine: `target/release/repotracker.exe` (`1.8.1`), token in Windows Credential Manager (`RepoTracker` / `worker_token`), scheduled via `RepoTrackerScan` Task Scheduler task (30m).
  - Pendragon (Linux, reachable via `ssh pendragon`): `~/.local/bin/repotracker` (`1.8.1`), token in `~/.config/repotracker/token.env` (`chmod 600`), scheduled via systemd user timer `repotracker-scan.timer` (30m).

---

## 2. Active Product Principles & Guardrails

1. **Full MCP Parity:** Every capability added to the desktop app or Worker (machine enrollment, pairing codes, machine rename/revoke/remove, attention thresholds) shares one Worker service layer (`worker/src/enrollment.ts`) and is exposed via both REST (`/v1/*`) and MCP (`/mcp`).
2. **Always-Visible Background Feedback:** Any time background work runs (local scan, remote Worker sync, Radar refresh, updater check/download, machine admin actions), display a live animation or bar (`ActivityBar`, header spinner pill, `SyncScreen` progress bar).
3. **One-Time Pairing Codes & Safe Secret Handling:**
   - Format: `RT-XXXX-XXXX-XXXX` (12 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 60-bit entropy via `crypto.getRandomValues`).
   - Only SHA-256 hashes (`code_hash`, `token_hash`) live in D1; `list_pairing_codes` returns only public `code_id` (`pair_xxxxxxxx`) and masked `code_hint` (`RT-XX**`).
   - Redemption is atomic (`UPDATE ... WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?`).
   - Redeemed bearer tokens are stored directly by Rust into Windows Credential Manager or `~/.config/repotracker/token.env` (`0600`) and are NEVER returned to JS or printed to stdout.
   - `authenticateMachine` checks static `MACHINE_TOKENS_JSON` first, then D1 `machine_tokens` (`revoked_at IS NULL`).
4. **Hard Operational Guardrails:**
   - **Ask Brandon first** before running any `wrangler deploy`, remote `wrangler d1 migrations apply`, `wrangler secret put`, `git commit`, `git push`, or Pendragon write command.
   - Verify `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b` and `npx wrangler whoami` before any Wrangler write; abort immediately if Wellforce appears.
   - **Never push a manual release tag:** `.github/workflows/release.yml` reads `"version"` from `src-tauri/tauri.conf.json` on push to `main` and creates the release tag/assets automatically.
   - Keep files under 500 lines and React components under 300 lines; Biome clean with zero `!` or unsafe `as` casts in new TypeScript; Tabler Icons (`@tabler/icons-react`) only.
   - Communication style: never use em dashes or double hyphens in prose/replies.

---

## 3. Completed & Verified in Working Tree (Phase A Complete at `1.9.0` / `1.9.0.0`)

### Plan, Migrations, Versioning, & Docs
- `tasks/machines-pairing-and-mcp-parity.md` & `tasks/HANDOFF.md`
- `worker/migrations/0002_machine_enrollment.sql` (`machine_tokens` & `pairing_codes` tables + indexes)
- `worker/test/d1-shim.ts` (loads all sorted `*.sql` files in `worker/migrations/`)
- Bumped versions to `1.9.0` / `1.9.0.0` in `Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, `worker/src/mcp_tools.ts`, and `worker/test/mcp.test.ts` (`Cargo.lock` synced)
- Updated `CHANGELOG.md` (`## [1.9.0.0] - 2026-12-18`) and `README.md`

### Worker, REST API, & 18-Tool MCP (`worker/` + `skills/`)
- `worker/src/auth.ts` (D1 `machine_tokens` auth fallback + `last_used_at` update + `listMachineAuthSummary`)
- `worker/src/enrollment.ts` (453 lines: domain logic + `DomainError`, atomic redemption, pairing codes, machine rename/revoke/remove, attention threshold config)
- `worker/src/enrollment_routes.ts` (Hono handlers)
- `worker/src/app.ts` (routes: `/v1/machines/:id`, `/v1/machines/:id/revoke`, `/v1/pairing-codes`, `/v1/pairing-codes/:code_id`, `/v1/pairing-codes/redeem`, `/v1/attention/config`)
- `worker/src/read_api.ts` & `worker/src/mcp_queries_overview.ts` (enrich machines with `auth_source` and `active_token_count`)
- `worker/src/mcp_helpers.ts` & `worker/src/mcp_admin_tools.ts` (8 new MCP tools: `create_pairing_code`, `list_pairing_codes`, `revoke_pairing_code`, `update_machine`, `revoke_machine_tokens`, `remove_machine`, `get_attention_config`, `update_attention_config`)
- `worker/src/mcp_tools.ts` (`1.9.0`, exposes 18 MCP tools)
- `skills/manage-machines.md`
- `worker/test/enrollment.test.ts` & `worker/test/mcp.test.ts`

### Rust Core, CLI, & Tauri Backend
- `crates/repotracker-core/src/worker_client.rs` (`auth_source`, `active_token_count` on `WorkerMachineSummary`)
- `crates/repotracker-core/src/token.rs` (`store_machine_token_for_platform`)
- `crates/repotracker-core/src/worker_admin.rs` & `crates/repotracker-core/src/lib.rs` (HTTP client for pairing & machine admin)
- `crates/repotracker-cli/src/main.rs` & `crates/repotracker-cli/src/admin_commands.rs` (`repotracker pair <url> <code>`, `repotracker machines list|pair-code|revoke|remove`)
- `src-tauri/src/commands/worker.rs`, `worker_admin.rs`, `mod.rs`, `src-tauri/src/lib.rs` (7 IPC handlers: `worker_create_pairing_code`, `worker_list_pairing_codes`, `worker_revoke_pairing_code`, `worker_redeem_pairing_code`, `worker_update_machine`, `worker_revoke_machine_tokens`, `worker_remove_machine`)

### Desktop UI (`src/`)
- `src/types/worker.ts`, `src/types/worker-admin.ts`, `src/types/worker-admin.test.ts`, `src/lib/tauri.ts`
- `src/components/settings/PairMachineForm.tsx`, `src/components/settings/WorkerSettings.tsx` (`Pair with a Pairing Code` drawer)
- `src/components/wizard/StepWorker.tsx` (`Pair with Code (Recommended)` / `Manual Token` mode toggle)
- `src/components/dashboard/AddMachineModal.tsx` (253 lines), `src/components/dashboard/MachineCard.tsx` (211 lines), `src/components/dashboard/MachinesView.tsx` (281 lines)
- `src/components/dashboard/DashboardRemoteBody.tsx`, `DashboardHeader.tsx` (`232` lines), `DashboardSidebar.tsx` (`Machines` nav item + count pill), `DashboardShell.tsx` (`249` lines, wired `MachinesView` + `machinesBusy` into `ActivityBar`)

### Observed Verification Results (Checkpoint 2)
- **Rust (`1.9.0`):** `cargo test` passed all 16 workspace tests (`app_lib`: 3, `cli_exit_codes`: 1, `repotracker_core`: 4, `push_outbox`: 1, `scanner_integration`: 6, `schema_parity`: 1); `cargo clippy` passed with 0 warnings.
- **Worker (`1.9.0`):** `tsc` typecheck passed; `vitest` passed 4 files / 16 tests; Wrangler bundle dry-run check exited 0 printing `bundle ok` (`worker/dist` cleaned up).
- **Frontend (`1.9.0.0`):** Biome passed on all 14 modified/created `src/` files with 0 errors and 0 warnings; `tsc` exited 0; root `vitest` passed all 10 files / 33 tests; `vite build` succeeded (`dist/assets/index-DNrkp5On.js`, 10.48s; `tsconfig.tsbuildinfo` cleaned up).
- **Line-count check:** Longest file is `worker/src/enrollment.ts` (`453` lines < `500`); longest React component across all touched/new components is `MachinesView.tsx` (`281` lines < `300`).

---

## 4. Next Steps: Phase B Rollout (Awaiting Brandon's Explicit Approval)

Run ONLY after Brandon replies approving Phase B:

1. **Apply Remote D1 Migration `0002`:**
   - Inside `worker/`, set `CLOUDFLARE_ACCOUNT_ID=4d6f253ea9728a32ddb670e8289f7e2b`, run `npx wrangler whoami` confirming personal account only, then run `npx wrangler d1 migrations apply repotracker --remote`.
2. **Deploy Worker `1.9.0`:**
   - Run `npx wrangler deploy` inside `worker/`, verify `/health` returns ok, verify `GET /v1/machines` returns `auth_source` & `active_token_count`, and verify `18` MCP tools initialize at `version: "1.9.0"`.
3. **Commit & Push `main` (Triggering Signed CI Release `v1.9.0`):**
   - Stage & commit all Phase A changes (excluding build artifacts/secrets), push `origin main` (NO manual git tag), watch `.github/workflows/release.yml` succeed, and verify `latest.json` on GitHub Release `v1.9.0`.
4. **Update CLIs (`1.9.0`):**
   - Rebuild `repotracker-cli` release binary locally on Colt-Shine and remotely on Pendragon (`~/.local/bin/repotracker`) using `ssh pendragon 'bash -lc "..."'`.
   - Test live `repotracker machines list` cleanly (read-only) and report completion so Brandon can click **Settings -> Updates -> Check for Updates -> Update Now** to upgrade desktop to `v1.9.0` (and test pairing another machine whenever ready).

---

## 5. Key Gotchas & Useful Commands

- **Pendragon uses `fish` as default shell:** Always wrap compound commands in `ssh pendragon 'bash -lc "..."'`.
- **Biome config is v2.4.9:** Use targeted `src/` paths; avoid `!` and unsafe `as` assertions in TypeScript.
- **`.gitignore` rule on Windows:** Never add `Icon?` (ignores `src-tauri/icons/` on case-insensitive Windows Git).
- **Quick local test suite:**
  - Worker: `pnpm --dir worker run typecheck && pnpm --dir worker test`
  - Root frontend + Worker Vitest: `pnpm exec tsc --noEmit && pnpm test`
  - Rust workspace: `cargo test --workspace --all-targets && cargo clippy --workspace --all-targets -- -D warnings`
