# RepoTracker v1.16.0 Plan: Cleanup Workbench, Plans View, Attention Snooze, and Opt-In Scheduled Fetch

## Goal
Ship the combined Track A (worktree triage, stash previews, and guarded local cleanup) and Track B (Plans view + `list_plans`, Attention snooze/acknowledge, Radar change-feed UI, and opt-in per-repo scheduled fetch) on top of the `v1.15.0` security baseline without expanding remote destructive attack surface.

## Security Alignment (`v1.15.0` Compatibility)
- Built cleanly after `v1.15.0` (`4066793`) with zero new Rust crates in `Cargo.lock` (preserving offline Pendragon builds).
- Preserves `read` vs `write` MCP scopes from migration `0007`: `list_plans` and enriched `list_stashes`/`list_worktrees` work under `read` scope; `snooze_attention` and `unsnooze_attention` require `write` scope.
- Destructive cleanup (stash drop, safe worktree remove/prune, merged branch delete) stays local-only (Desktop UI + CLI) with live git re-verification and zero force flags; remote jobs remain strictly allowlisted to `rescan` and `pull_safe`.
- D1 migration starts at `0008_snooze_and_plans.sql`; all Worker modules stay under 500 lines and React components under 300 lines.

## Phases
### Phase 1: Foundation (Rust Probes, Schema, Cleanup Core, D1 Migration `0008`)
- `crates/repotracker-core/src/schema.rs`: Add `PlanEntry`, `RepoState.plans`, `WorktreeState.ahead_of_default` / `agent_kind`, `StashEntry.sha` / `files_changed` / `insertions` / `deletions` / `files`.
- `crates/repotracker-core/src/probe_plans.rs`: Scan `tasks/` and `plans/` `.md` files (capped read size), extracting title, open `- [ ]` count, done `- [x]` count, `modified_at`, `committed` status, and `is_handoff`.
- `crates/repotracker-core/src/probe.rs` & `probe_parse.rs`: Stash SHA + numstat file/line preview stats (capped per repo), plus opt-in per-repo scheduled fetch using `.git/FETCH_HEAD` mtime.
- `crates/repotracker-core/src/probe_worktree.rs`: Add `ahead_of_default`, `agent_kind` (`claude`, `codex`, `agent`), and `classify_worktree_bucket`.
- `crates/repotracker-core/src/cleanup_actions.rs`: Live-verified `inspect_stash`, SHA-guarded `drop_stash`, `remove_safe_worktree`, `batch_remove_safe_worktrees`, and strict `delete_merged_branch` (`git branch -d`).
- `worker/migrations/0008_snooze_and_plans.sql`: Add `attention_snoozes` table.

### Phase 2: Core (Worker API, MCP Tools, CLI, Tauri IPC, Desktop UI)
- Worker modules `worker/src/plans.ts` and `worker/src/attention_snooze.ts`: `GET /v1/plans`, `GET /v1/attention/snoozes`, `POST /v1/attention/snooze`, `DELETE /v1/attention/snooze`, active snooze filtering on attention and changes queries, enriched worktree triage buckets and stash stats.
- MCP tools (`worker/src/mcp_tools.ts`, `worker/src/mcp_snooze_tools.ts`): `list_plans` (`read`), `snooze_attention` / `unsnooze_attention` / `list_snoozes`, plus `agent_only`/`bucket` filters on `list_worktrees` and `include_snoozed` on `list_attention`.
- CLI (`crates/repotracker-cli`): `repotracker plans`, `repotracker cleanup` (dry-run by default), and `repotracker config add-auto-fetch` / `remove-auto-fetch` / `set --auto-fetch-interval-hours`.
- Tauri commands (`src-tauri/src/commands/cleanup.rs`, `worker_snooze.rs`, `worker.rs`) and Desktop UI:
  - `PlansView.tsx` in top-level navigation.
  - `RadarView.tsx` + `RadarChangesBanner.tsx`: Snooze / unsnooze controls and collapsible recent appeared/resolved change feed.
  - `RepoStashesSection.tsx`: File/line badges, on-demand diff preview, confirmed SHA-guarded Drop.
  - `RepoWorktreesSection.tsx`: Triage buckets (`Safe to remove`, `Unique commits`, `Dirty`), agent badges, copyable commands, confirmed Remove / Batch remove safe.
  - `RepoBranchesSection.tsx`: Confirmed Delete merged branch.

### Phase 3: Polish (Opt-in Scheduled Fetch & Redaction/Config Parity)
- `AppScannerConfig.auto_fetch_repos` and `auto_fetch_interval_hours` (default 24h) wired into CLI, Tauri, and Worker Settings UI (`AutoFetchReposList.tsx`).
- Redaction parity on plans and stash file lists across Rust, Worker, MCP, and UI.

### Phase 4: Ship (`v1.16.0`) - Complete
- Passed full verification gates: Rust (`34` workspace tests, zero Clippy warnings, zero new crates), Worker (`29` tests, `tsc` clean, dry-run bundle `1573.38 KiB`), Frontend (Biome clean on all 40 touched files, `69` total Vitest tests, Vite production build ok, all React components under 300 lines).
- Applied `0008_snooze_and_plans.sql` to personal D1 (`4d6f253ea9728a32ddb670e8289f7e2b`, `3` commands, `0.93ms`), deployed Worker `1.16.0` (Version ID `1e60689c-31aa-4304-87f4-debd040ca61e`), pushed `a85632a` to `main` (CI run `50408806878`), rebuilt Colt-Shine and Pendragon CLIs at `1.16.0`, verified live `/v1/plans` (`183` open-task plans) and `/v1/attention/snooze` roundtrip, and updated `tasks/HANDOFF.md`.
