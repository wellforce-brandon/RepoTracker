# RepoTracker v1.9.0 Plan: Connected Machines Tab, Self-Service Pairing, & Full MCP Parity

## Goals
- Provide first-class visibility and lifecycle management for connected machines in a dedicated **Machines** sidebar tab.
- Enable zero-friction enrollment of new machines (`RT-XXXX-XXXX-XXXX` one-time pairing codes created in the UI or by AI via MCP, redeemed in the setup wizard, Settings, or `repotracker pair`).
- Expose 100% of machine enrollment, revocation, cleanup, and attention-threshold configuration through both REST (`/v1/*`) and MCP (`/mcp`) so Claude can automate onboarding and fleet management end-to-end.

## Infrastructure Override Note
- Per the project-level architecture decision recorded in [two-machine-repotracker.md](file:///C:/Github/RepoTracker/tasks/two-machine-repotracker.md), this app uses a Cloudflare Worker (`worker/`) and D1 database on Brandon's personal free-plan Cloudflare account (`4d6f253ea9728a32ddb670e8289f7e2b`) rather than the template's Pages + Northflank setup.

## Phase 1: Foundation (Worker & D1 Schema)
- Add `worker/migrations/0002_machine_enrollment.sql` for hashed `machine_tokens` and `pairing_codes` tables.
- Update `worker/test/d1-shim.ts` to apply all sorted `*.sql` migrations automatically.
- Update `worker/src/auth.ts` to authenticate `MACHINE_TOKENS_JSON` first and fall back to active rows in D1 `machine_tokens` (`revoked_at IS NULL`), plus report `auth_source` and `active_token_count`.

## Phase 2: Core (Enrollment Service, REST API, & 8 New MCP Tools)
- Add `worker/src/enrollment.ts` with atomic pairing-code redemption, D1 token minting/revocation, machine metadata edits, machine deletion, and `attention_config` management.
- Register REST routes (`/v1/pairing-codes`, `/v1/pairing-codes/redeem`, `PATCH/DELETE /v1/machines/:id`, `POST /v1/machines/:id/revoke`, `GET/PATCH /v1/attention/config`).
- Register 8 new MCP tools (`create_pairing_code`, `list_pairing_codes`, `revoke_pairing_code`, `update_machine`, `revoke_machine_tokens`, `remove_machine`, `get_attention_config`, `update_attention_config`) alongside existing 10 read-only tools.
- Document Claude workflow in `skills/manage-machines.md` and cover with Vitest suites (`worker/test/enrollment.test.ts` + `worker/test/mcp.test.ts`).

## Phase 3: Polish (Rust Core, CLI, & Tauri UI)
- Add `worker_admin.rs` HTTP client in `repotracker-core`, platform token storage (`store_machine_token_for_platform`), CLI `pair` + `machines` subcommands, and 7 `worker_*` Tauri IPC commands.
- Add **Machines** sidebar view (`MachinesView.tsx`), `AddMachineModal.tsx`, and reusable `PairMachineForm.tsx` inside both `StepWorker.tsx` and `WorkerSettings.tsx`.
- Wire background machine operations into `ActivityBar` and update `DashboardShell`, `DashboardHeader`, and `DashboardSidebar`.

## Phase 4: Ship (`v1.9.0`)
- Bump workspace/app/Worker/MCP versions to `1.9.0` / `1.9.0.0`, update `CHANGELOG.md` and `README.md`, pass all local test/lint/build gates (**Phase A**).
- Upon Brandon's approval (**Phase B**): apply remote D1 migration `0002`, deploy Worker `1.9.0`, push `main` for signed Windows CI release `v1.9.0`, and rebuild Pendragon CLI `1.9.0`.

## Progress Checkpoints
- **Checkpoint 1 (2026-12-18, paused cleanly at HEAD `636bc69`):**
  - Completed and verified Phase 1 (`0002_machine_enrollment.sql`, `d1-shim.ts`, `auth.ts`), Phase 2 (Worker `enrollment.ts`, `enrollment_routes.ts`, 18 MCP tools at `1.9.0`, `skills/manage-machines.md`, `enrollment.test.ts`, `mcp.test.ts`), Rust/CLI/Tauri IPC (`worker_admin.rs`, `pair`/`machines` CLI, 7 `worker_*` Tauri commands), and frontend types/IPC/`PairMachineForm.tsx`.
- **Checkpoint 2 (2026-12-18, Phase A Complete & Verified at HEAD `636bc69`, paused awaiting Phase B approval):**
  - Completed Desktop UI (`AddMachineModal.tsx`, `MachineCard.tsx`, `MachinesView.tsx`, `DashboardRemoteBody.tsx`, `StepWorker.tsx` pairing mode, `WorkerSettings.tsx` pairing drawer, `DashboardSidebar.tsx`/`DashboardHeader.tsx`/`DashboardShell.tsx` `Machines` view + `ActivityBar` busy hook).
  - Bumped versions to `1.9.0` / `1.9.0.0` across `Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json`, `worker/package.json`, updated `CHANGELOG.md` and `README.md`.
  - Passed all local gates: Rust (`16` tests + Clippy 0 warnings), Worker (`tsc`, `16` tests, Wrangler bundle ok), Biome (`14` files / 0 warnings), `tsc`, root Vitest (`10` files / `33` tests), Vite production build (`10.48s`), and line-count checks (`max 453` lines/file, `max 281` lines across touched/new React components). Ready for Phase B rollout upon Brandon's approval. See [HANDOFF.md](file:///C:/Github/RepoTracker/tasks/HANDOFF.md).

## Lessons Learned / Gotchas
- **Raw secrets never touch D1 or JS**: Pairing codes and issued machine bearer tokens are hashed (SHA-256) before storing in D1; `worker_redeem_pairing_code` stores the minted bearer token directly into the OS keychain / `token.env` from Rust without returning raw secrets to JS.
- **Public `code_id` vs secret `code_hash`**: Pairing code listings return only public `code_id` and a masked prefix (`code_hint`) so neither humans nor LLMs can replay active pairing codes from list outputs.
- **Static env secret backfill warning**: Revoking a D1 token removes D1 access immediately, while machines configured via static Wrangler secret `MACHINE_TOKENS_JSON` still require clearing/rotating `MACHINE_TOKENS_JSON`; `revoke_machine_tokens` reports `has_static_env_token` clearly.
