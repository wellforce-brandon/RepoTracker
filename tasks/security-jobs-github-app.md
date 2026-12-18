# RepoTracker v1.15.0 Plan: Remote Jobs Hardening, Attention Delta Tracking, GitHub App PR Sync, and Managed Token Auth

## Goal
Deliver the combined security and low-maintenance upgrade across Phases 1, 2 (Worker code ready for GitHub App secrets), and 3 (Option A: managed D1 machine tokens with one-time auto-exchange, Linux 0600 direct credential reads, scoped MCP tokens, and in-app 401 re-pair banner) while shipping live up to external blockers.

## Milestones
### Milestone 0: Baseline Hygiene (`v1.14.1`)
- Confirmed `v1.14.1` already committed and pushed (`ff44128`, `c74e616`) with clean working tree and passing checks (Biome, TypeScript, 60 tests, Vite build, `cargo check --offline`).

### Milestone 1: D1 Migrations (`0005`, `0006`, `0007`) & Worker Upgrades
- `0005_jobs_hardening_and_attention_history.sql`: `machines.accept_jobs_from`, `machines.role` (promoting `colt-shine` to `admin`), `remote_jobs.lease_expires_at`, `attention_items.first_seen_at` and `resolved_at` with index.
- `0006_github_sync_status.sql`: `github_sync_status` for per-owner missing-installation tracking.
- `0007_token_auth_and_mcp_scopes.sql`: `machines.revoked_at`, `revoked_reason`, `last_auth_error`, `machine_tokens.exchanged_from_static`, and `mcp_tokens` (`read` vs `write` scopes).
- Fix `worker/src/auth.ts` early-return bug when `MACHINE_TOKENS_JSON` is empty; add `role`, `ALLOW_STATIC_TOKENS`, `authenticateStaticMachine`, scoped `authenticateMcp`, `isAdminCaller`, and `canManageMachine`.
- Harden remote jobs (`accept_jobs_from` enforcement on create/cancel, reject `agent_never_seen`, pure read projection with zero D1 writes on GET/`list_remote_jobs`, UTF-8 byte cap, unknown stored action rejection, 60s heartbeat extending lease, `partial` and `completed_late` statuses).
- Attention history diffed upsert (`first_seen_at` / `resolved_at`), `WHERE resolved_at IS NULL` across active queries, 30-day retention of resolved rows, `GET /v1/attention/changes`, and MCP tool `list_changes(since)` (28 tools total).
- Admin scoping on pairing, revoke, remove, attention config, and MCP token routes; one-time `POST /v1/auth/exchange` endpoint; D1-managed `mcp_tokens` CRUD routes.
- Dormant-ready GitHub App PR sync (`worker/src/github_app.ts` with RS256 WebCrypto JWT + PKCS#1 to PKCS#8 DER wrapper + per-owner token caching + batched GraphQL sync in `github_sync.ts` + `github_sync_missing` attention items).

### Milestone 2: Rust Core, CLI, Tauri Backend, & Desktop UI (`v1.15.0`)
- Direct Linux `~/.config/repotracker/credentials` read with strict mode `0600` and UID check; local managed store precedence over `REPOTRACKER_TOKEN`; one-time auto-exchange via `POST /v1/auth/exchange`.
- `job_executor.rs` status fix (`failed` when all repos errored, `partial` when mixed, `succeeded` only when zero errors) and 60s `execute_claimed_job_with_heartbeat` wrapper in both CLI agent and Tauri background agent.
- Tauri commands and UI for `accept_jobs_from`, `partial`/`completed_late` job badges, `AuthRepairBanner` on 401, and `McpTokensSection` in Worker Settings.
- Version bump to `1.15.0` / `1.15.0.0`, docs & skills updates, full Rust, Worker, and Frontend verification gates.

### Milestone 3: Ship `v1.15.0` Live
- Verify personal Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`), apply remote D1 migrations `0005`, `0006`, `0007`, deploy Worker `1.15.0`, verify `/health` and unauthenticated `POST /mcp` (`401`).
- Commit and push `v1.15.0` to `origin/main` for signed Windows NSIS release `v1.15.0`.
- Rebuild and run `repotracker 1.15.0` on Colt-Shine and Pendragon (offline `git archive` build on Pendragon) to trigger automatic static-to-D1 token exchange and verify live `repotracker-agent.service`.
- Verify live `GET /v1/attention/changes?since=0`, remote `rescan` job, and machine auth statuses.

### Milestone 4: External Blockers (Handed Off to Brandon)
- Create and install GitHub App on `wellforce-brandon` and `BoardPandas`, add `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` via `wrangler secret put`.
- Update Colt-Shine Desktop App to `v1.15.0` via Settings Update UI.
- Create D1-managed MCP token in Settings and update Wellforce MCP Hub (`custom:repotracker`); inspect Hub tool prefix/manifest rules for read-only hints.
- Remove `REPOTRACKER_TOKEN` env var from Windows and Pendragon, then flip `ALLOW_STATIC_TOKENS = "false"` and remove `MACHINE_TOKENS_JSON` / `MCP_TOKEN_HASH` Wrangler secrets.

## Progress Checkpoints
- Plan created: 2026-12-18 (Milestone 1 started on clean HEAD `c74e616`).
- Milestone 0 confirmed: `v1.14.1` already shipped (`ff44128`, `c74e616`).
- Milestone 1 & 2 complete and locally verified:
  - D1 migrations `0005_jobs_hardening_and_attention_history.sql`, `0006_github_sync_status.sql`, and `0007_token_auth_and_mcp_scopes.sql`.
  - Worker `1.15.0` (`tsc --noEmit` clean, 7 test files / 28 tests passed, dry-run bundle `1553.80 KiB / gzip: 279.56 KiB`, all `worker/src/*.ts` under 500 lines).
  - Rust workspace `1.15.0` (`cargo check --offline -p repotracker-cli` passed with zero new crates in `Cargo.lock`, 31 workspace tests passed, `cargo clippy --workspace --all-targets -- -D warnings` clean).
  - Frontend `1.15.0.0` (Biome clean across 41 touched files, `tsc --noEmit`, 18 test files / 65 tests passed, Vite build ok, all touched React components strictly under 300 lines; `DashboardShell.tsx` 297 lines).
- Milestone 3 (Worker deploy) complete:
  - Verified personal Cloudflare account (`rememberdafuture@gmail.com` / `4d6f253ea9728a32ddb670e8289f7e2b`).
  - Applied remote D1 migrations `0005` (`10` commands, `2.30ms`), `0006` (`2` commands, `0.43ms`), and `0007` (`7` commands, `1.40ms`).
  - Deployed Worker `1.15.0` (Version ID `dd334b22-f947-4de1-aeda-df64e6cbeda9`), `/health` returned `{"ok":true,"service":"repotracker-worker"}`, unauthenticated `POST /mcp` returned `401`.
- Milestone 3 (CLI cutover & live E2E verification) complete:
  - Pushed `0c412b3` to `origin/main` (Release CI run `50405851458`).
  - Colt-Shine CLI `1.15.0` auto-exchanged static token into Windows Credential Manager (`token_source=keychain`, `auth=both`, `tokens=2`, `39` repos, `dirty=15`).
  - Pendragon CLI `1.15.0` built offline (`22.20s`), installed atomically, auto-exchanged into `~/.config/repotracker/credentials` (`600 brandon`, `token_source=credentials`, `auth=both`, `tokens=2`), `repotracker-agent.service` restarted (`active`, `agent=ready`).
  - Live `GET /v1/attention/changes?since=0&limit=2` returned `HTTP 200` (`appeared_count: 113`, `resolved_count: 1`).
  - Live member isolation verified: Pendragon `POST /v1/pairing-codes` returned `HTTP 403`.
  - Live remote `rescan` job `9beb5605-8490-4c71-929f-08606662e5c0` completed (`succeeded`, snapshot `52b7f794-c1b2-4981-ba87-d8bb57739a3b`, `29` repos, `0` errors).
- Milestone 4 (GitHub App live + static machine token retirement) complete:
  - Signed desktop release `v1.15.0` CI run `50405851458` completed (`success`).
  - Removed `EnvironmentFile=%h/.config/repotracker/token.env` from Pendragon systemd units, reloaded daemon, restarted `repotracker-agent.service` (`active`), deleted `~/.config/repotracker/token.env`, and verified `scan --push` via `~/.config/repotracker/credentials` (`600 brandon`).
  - Added admin-only `POST /v1/github/sync`, flipped `ALLOW_STATIC_TOKENS = "false"` in `worker/wrangler.toml`, uploaded `GITHUB_APP_ID` (`6291599`) and `GITHUB_APP_PRIVATE_KEY` on personal account `4d6f253ea9728a32ddb670e8289f7e2b`, deployed Worker `e11749b3-26ae-4e2a-8300-3340999d16ce`, and permanently deleted `MACHINE_TOKENS_JSON` (retaining `MCP_TOKEN_HASH` until Hub swap).
  - Verified both machines on pure D1 auth (`colt-shine`: `auth=d1 tokens=1`; `pendragon`: `auth=d1 tokens=1 agent=ready`).
  - Triggered live `POST /v1/github/sync`: `syncedRepos: 41`, `openPrs: 18` across `boardpandas` (`194678052`, including `supportforge-platform #556` `review_required`) and `wellforce-brandon` (`194678025`); `missingOwners` surfaced `aumatahq`, `ghost-foundry`, `h3ikablad3`, `redsovereignone`, `support-forge` cleanly in `github_sync_status`.

## Lessons Learned / Gotchas
- Fixing the empty `MACHINE_TOKENS_JSON` early return in `worker/src/auth.ts` before retiring static tokens prevents locking out every D1-paired machine.
- In `ensure_managed_worker_token`, checking `source == "env" || !token.starts_with("rtk_")` ensures machines that already keep a legacy static token inside Windows Credential Manager also auto-exchange cleanly on first run.
- GitHub App private keys download as PKCS#1 (`BEGIN RSA PRIVATE KEY`), whereas WebCrypto `crypto.subtle.importKey("pkcs8", ...)` requires PKCS#8; wrapping PKCS#1 into PKCS#8 `PrivateKeyInfo` DER in `worker/src/github_app.ts` lets `wrangler secret put` accept GitHub's downloaded PEM directly.
- D1 binds numeric parameters as REAL: always cast timestamps and flags with `CAST(? AS INTEGER)` on write and parse with `toInt()` / `toNullableInt()` on read.
- Splitting `jobs_lifecycle.ts` out of `jobs.ts` and deduplicating `buildAttentionDiffStatements` in `attention.ts` kept every Worker module under the 500-line ceiling (`attention.ts` at 497 lines).
- Keep `DashboardShell.tsx` under 300 lines (297 lines) and mount `McpTokensSection` inside `SettingsPanel.tsx` so `WorkerSettings.tsx` stays at 285 lines.
