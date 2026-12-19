---
status: done
---

# Public Handoff & Open-Source Readiness

Make RepoTracker turnkey for both teammates and public open-source users by removing all hardcoded personal identifiers, enabling self-service Cloudflare Worker bootstrapping, upgrading the first-run setup wizard, and publishing cross-platform CLI binaries alongside the Windows desktop installer.

## Phase 1: Foundation (Worker Decoupling & First-User Bootstrap)
- Create `worker/wrangler.toml.example` without personal `account_id` or `database_id`; gitignore `worker/wrangler.toml` (keeping local copy intact via `git rm --cached`).
- Update `worker/package.json` `check-bundle` script to work with either `wrangler.toml` or `wrangler.toml.example`.
- Update `worker/src/auth.ts` so empty `ADMIN_MACHINE_IDS` returns an empty set instead of hardcoded `["colt-shine"]`.
- Update `worker/src/enrollment.ts` (`redeemPairingCode`) so the first machine enrolled when zero admin machines exist automatically receives `role = 'admin'`, while subsequent machines receive `role = 'member'`.
- Add `scripts/setup-worker.mjs` (wired as `pnpm --dir worker run setup`) to guide a new user through creating D1, applying migrations, deploying the Worker, and inserting an initial one-time admin pairing code into D1.
- Remove hardcoded personal machine names from MCP tool descriptions in `worker/src/mcp_tools.ts` and `worker/src/mcp_job_tools.ts`.
- Add Worker tests verifying empty `ADMIN_MACHINE_IDS` default and automatic first-admin promotion on initial pairing code redemption.

## Phase 2: Core (Rust & Desktop Personal Defaults Cleanup)
- Add `personal_owners: Vec<String>` (`#[serde(default)]`) to `AppScannerConfig` and `ProbeOptions`; replace hardcoded `PERSONAL_OWNERS = ["wellforce-brandon"]` in `prep_scan.rs` and `usePrepWizard.ts`.
- Add Tauri command to sync `personal_owners` / `scan_roots` into `config.json` and check environment prerequisites (`git`, `gh`, `t3`, OS hostname).
- Replace hardcoded `"Brandon"` in `crates/repotracker-core/src/prep_handoff.rs` with `"the user"`.
- Remove hardcoded `"pendragon"` default from `ssh_remote_host` in `useConfig.ts`, `useMachineSnapshots.ts`, and `GeneralSettings.tsx`; only show the SSH remote tab in `ReposSliceRail.tsx` / `ReposWorkspace.tsx` when an SSH host is explicitly configured.
- Replace `"colt-shine"` / `"Colt-Shine"` fallbacks in `App.tsx` and `DashboardShell.tsx` with `"this-machine"` / `"This Machine"`.
- Replace personal Worker URL fallback in `AddMachineModal.tsx` and personal placeholders across Settings, Wizard, and CLI help text.

## Phase 3: Polish (First-Run Setup Wizard Upgrade)
- Upgrade `StepWelcome.tsx` with live environment preflight checks (`git`, `gh`, optional `t3`) and a mode selector (**Single Machine (Local Only)** vs. **Multi-Machine (Cloudflare Worker)**).
- Skip the Worker step cleanly when Local Only mode is chosen.
- Upgrade `StepGitHub.tsx` to persist the detected `gh` username as a personal owner for Repo Prep.
- Upgrade `StepWorker.tsx` with a 3rd **"Deploy New Worker"** tab providing copyable `pnpm --dir worker run setup` instructions and a quick switch back to **Pair with Code**.
- Upgrade `StepDone.tsx` to sync chosen scan directories into `AppScannerConfig` (`config.json`) in addition to SQLite so the CLI works immediately.
- Add a **"Re-run Setup Wizard"** button in `GeneralSettings.tsx` (wired from `App.tsx`) with a Cancel button when re-running on an already-configured install.

## Phase 4: Ship (Release Packaging, Scripts, Docs, Verification)
- Update `.github/workflows/release.yml` to build and attach prebuilt `repotracker` CLI binaries (Windows, Linux x64, macOS) to GitHub Releases alongside the signed Windows NSIS desktop installer.
- Parameterize `scripts/rotate-token.ps1` (remove personal account ID, Worker URL, machine IDs, and Wellforce references).
- Rewrite `README.md` with clear **Desktop Quick Start (Local Only)** and **Self-Hosting Multi-Machine & MCP** sections, plus a **Forking & Self-Publishing** note for Tauri updater keys.
- Add `docs/self-hosting.md` for full Worker, D1, GitHub App PR sync, and MCP setup.
- Genericize `skills/*.md`, `docs/agent-review.md`, and `LICENSE`.
- Run full test suites (Vitest frontend, Vitest worker, `cargo test`, `cargo clippy`, `pnpm run build`, Biome) and grep-audit for leftover personal identifiers.

## Lessons Learned / Gotchas
- When auto-promoting the first paired machine to `admin` on a fresh Cloudflare D1 deployment, always guard it behind BOTH `SELECT COUNT(*) FROM machines WHERE role = 'admin' === 0` AND `parseDefaultAdminMachineIds(env.ADMIN_MACHINE_IDS).size === 0` so deployments using static `ADMIN_MACHINE_IDS` never accidentally promote a paired member machine before the admin pushes its first snapshot.
- Using `git rm --cached worker/wrangler.toml` with `.gitignore` removes personal Cloudflare `account_id`/`database_id` from source control without disturbing an existing developer's local deployment file on disk.
- Defaulting `ssh_remote_host` to `""` and hiding the SSH fallback rail button unless explicitly set prevents single-machine users from seeing a broken remote machine entry out of the box.
