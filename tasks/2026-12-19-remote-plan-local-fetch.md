---
status: done
created: 2026-12-19
---
# Plan: Remote Plan Fetch, Cached Viewing, and Local Save

- **Upstream Intent:** [intent/remote-plans-unreadable-locally/intent.md](../intent/remote-plans-unreadable-locally/intent.md)
- **Target Scope:** Let the RepoTracker desktop app fetch Markdown plans that only exist on remote machines, view them read-only in `PlanViewerModal`, and save copies into a user-configurable local folder (for example `C:\Users\B_StL\OneDrive\Documents\RepoTracker\Files`) so they can also be opened in the OS default Markdown app.

## Decisions & Architecture Summary

1. **Retrieval order (easiest universal path first, fast path layered in):**
   - **Universal path (Phase 1 + 2):** New Worker remote job action `read_plan_file`. Works for committed, uncommitted, and local-only plans on any enrolled online machine with `allow_remote_actions = true`, reusing existing machine auth, job policies, and `read_local_plan_file` path validation.
   - **Instant fast path (Phase 3):** For plans that are committed (`!group.allUncommitted`) in a GitHub-backed repo, try `gh api` (`repos/{owner}/{repo}/contents/{path}?ref={branch}`) first for sub-second retrieval even if the remote host is offline, automatically falling back to the `read_plan_file` remote job if `gh` is unavailable, unauthenticated, or returns 404 (unpushed commit or local-only repo).
2. **Both UX modes supported cleanly:**
   - **View Plan (cached):** Fetches into an app-managed local cache (`%LOCALAPPDATA%/RepoTracker/remote-plan-cache/<machine_id>/<repo_slug>/<rel_path>`) and opens `PlanViewerModal` in read-only mode.
   - **Save Locally:** Fetches (or copies from fresh cache) into the user-configured `saved_files_dir` (defaulting to `<Documents>/RepoTracker/Files`, configurable via folder picker in Settings, stored as `<saved_files_dir>/<machine_id>/<repo_slug>/<rel_path>`). Once saved locally, **Open in App**, **Reveal in Folder**, and **Refresh Copy** are enabled.
3. **Read-only boundary for remote copies:**
   - Local-clone write actions (`Mark Done`, `Superseded`, `Park`, `Write Tags`, and `Review in T3 Code`) remain hidden/disabled for remote copies so a user never edits a stale mirror thinking it updates the remote repo.
   - A small sidecar metadata file (`.repotracker-meta.json` in the cache/save root or per-file index in SQLite `app_config` / local JSON index) tracks `source_machine_id`, `source_display_name`, `source_kind` (`remote_job` or `github_api`), `fetched_at`, and `remote_modified_at` so the UI can flag when a saved copy is older than the latest remote snapshot.
4. **Project & KB Constraints Baked In:**
   - Zero new Rust crates in `Cargo.lock` (preserves offline Pendragon builds).
   - Keep Rust and Worker files under 500 lines; React components under 300 lines.
   - Never run blocking `std::fs` calls on the Tokio async executor: wrap disk IO in `tokio::task::spawn_blocking` (LL-G Rust HIGH).
   - Spawn all child processes (`gh`, `powershell.exe`, `open`, `xdg-open`) through `hidden_command` so Windows never flashes console windows (LL-G Rust HIGH).
   - Validate all Tauri IPC payloads with runtime type guards instead of `as` casts (LL-G TypeScript / `debugging.md`).
   - Maintain Rust MSRV 1.80 compatibility (`Option::map_or`, not `Option::is_none_or`).
   - Use `cn()` for merged Tailwind classes and no spaces inside arbitrary brackets (LL-G Tailwind).
   - Pause before any `git commit`, `git push`, or `wrangler deploy`, and evaluate the built Worker bundle before deploy (LL-G Cloudflare HIGH).

```mermaid
flowchart LR
    UI["PlanReviewActionBar / PlanViewerModal"] --> Hook["useRemotePlanFetch hook"]
    Hook -->|Committed + GitHub repo| GH["Tauri fetch_github_plan_file_cmd (gh api)"]
    GH -->|Hit| Store["Tauri save_remote_plan_copy_cmd (cache or saved_files_dir)"]
    GH -->|Miss / Uncommitted / Offline gh| Job["worker_create_remote_job (read_plan_file)"]
    Hook -->|Uncommitted / Local-only| Job
    Job --> Worker["Cloudflare Worker (/v1/machines/:id/jobs)"]
    Worker --> Agent["Remote repotracker agent (job_executor.rs)"]
    Agent -->|validate_plan_rel_path + redact check| Disk["Remote repo .md file"]
    Disk --> Agent --> Worker --> Hook --> Store
    Store --> Viewer["PlanViewerModal (read-only)"]
    Store --> OSApp["open_saved_plan_file_cmd (default OS app)"]
```

## Phases

### Phase 1: Foundation (Worker Remote Job & Core Safe File Reader)

- [x] **Step 1.1 (Worker job contract):**
  - **Files:** [worker/src/jobs_types.ts](file:///C:/Github/RepoTracker/worker/src/jobs_types.ts), [worker/src/jobs.ts](file:///C:/Github/RepoTracker/worker/src/jobs.ts)
  - Add `"read_plan_file"` to `RemoteJobAction` and `VALID_ACTIONS`.
  - Extend `RemoteJobPayload` with `rel_path?: string` and `source_worktree?: string` (optional worktree name/hint, never a raw filesystem path).
  - Add `normalizeReadPlanPayload()` validating:
    - `repo_key`: required non-empty lowercase string, max 300 chars, no control chars.
    - `rel_path`: required relative `.md` path, max 400 chars, no `..`, no drive letters, no leading `/` or `\`, no control chars.
    - `source_worktree`: optional safe slug/segment (max 160 chars, no `..` or control chars).
  - Update the invalid-action error message in [worker/src/jobs.ts](file:///C:/Github/RepoTracker/worker/src/jobs.ts#L67-L73) to include `self_update` and `read_plan_file`.
  - Raise `serializeResultCapped()` limit specifically for `read_plan_file` (or overall cap) from 64 KB to 384 KB (leaving comfortable margin under Cloudflare D1's 1 MB row limit while holding up to 256 KB of raw Markdown plus JSON escaping and metadata). Include `{ truncated: true, action: "read_plan_file", size_bytes }` on fallback.
- [x] **Step 1.2 (Rust core payload & remote job executor):**
  - **Files:** [crates/repotracker-core/src/worker_jobs.rs](file:///C:/Github/RepoTracker/crates/repotracker-core/src/worker_jobs.rs), [crates/repotracker-core/src/job_executor.rs](file:///C:/Github/RepoTracker/crates/repotracker-core/src/job_executor.rs), [crates/repotracker-core/src/plan_actions.rs](file:///C:/Github/RepoTracker/crates/repotracker-core/src/plan_actions.rs)
  - Add `rel_path: Option<String>` and `source_worktree: Option<String>` to `RemoteJobPayload` in `worker_jobs.rs`.
  - Add a size-capped helper `read_local_plan_file_with_limit(repo_path, rel_path, max_bytes)` in `plan_actions.rs` (defaulting `read_local_plan_file` to 512 KB, and using 256 KB for remote jobs).
  - Add `"read_plan_file"` branch to `execute_claimed_job_with_outbox()` in `job_executor.rs`:
    1. Reject if `cfg.redacted_repos` matches `repo_key` (or `repo.name`) with a clear privacy refusal message.
    2. Scan configured `scan_roots` (without `fetch`) to resolve `repo_key` (and matching secondary worktree if `source_worktree` is provided).
    3. Verify the target file is inside the resolved repo/worktree via `validate_plan_rel_path` (blocks symlinks, traversal, non-`.md`).
    4. Skip/refuse gitignored files if privacy rules apply, or check against discovered plan entries from the repo probe so only actual discovered plan files can be read remotely.
    5. Return `{ action: "read_plan_file", repo_key, repo_name, path, content, size_bytes, truncated, modified_at, machine_id }`.
- [x] **Step 1.3 (Local storage & path safety module in `repotracker-core`):**
  - **File (new):** `crates/repotracker-core/src/remote_plan_files.rs` (re-exported from `crates/repotracker-core/src/lib.rs`)
  - Pure, unit-tested helpers for:
    - Default `saved_files_dir`: OS Documents folder + `RepoTracker/Files` (falling back to local data dir if Documents is unavailable).
    - Default `remote_plan_cache_dir`: OS local data dir + `RepoTracker/remote-plan-cache`.
    - Safe path builder `resolve_remote_plan_target(base_dir, machine_id, repo_name, rel_path)` that sanitizes `machine_id` and `repo_name` to safe directory segments and validates `rel_path` (relative `.md`, no `..`, no symlinks, canonicalized under `base_dir`).
    - Atomic write (`write_remote_plan_copy`) creating parent directories, writing to a `.tmp` sibling, and renaming into place, plus updating a lightweight metadata index JSON (`index.json` at base dir root) recording `{ machine_id, machine_name, repo_key, repo_name, rel_path, saved_path, source_kind, fetched_at, remote_modified_at, size_bytes, truncated }`.
    - Lookup (`find_remote_plan_copy`), list (`list_remote_plan_copies`), and stale-cache cleanup helper (pruning cache entries older than 14 days on demand, never touching user-saved `Files` copies).
    - Warning check if `saved_files_dir` overlaps any configured `scan_roots` (excluding `OneDrive` default ignore).

### Phase 2: Core (Tauri Commands, Settings, and Remote Fetch UX)

- [x] **Step 2.1 (Tauri backend commands):**
  - **Files:** [src-tauri/src/commands/worker_jobs.rs](file:///C:/Github/RepoTracker/src-tauri/src/commands/worker_jobs.rs), [src-tauri/src/commands/plans.rs](file:///C:/Github/RepoTracker/src-tauri/src/commands/plans.rs), [src-tauri/src/lib.rs](file:///C:/Github/RepoTracker/src-tauri/src/lib.rs)
  - Update `worker_create_remote_job` to accept optional `rel_path: Option<String>` and `source_worktree: Option<String>`.
  - Add Tauri commands (all disk IO inside `tokio::task::spawn_blocking`):
    - `get_default_saved_files_dir_cmd() -> Result<String, String>`
    - `save_remote_plan_copy_cmd(target_kind: "cache" | "saved", custom_saved_dir: Option<String>, machine_id: String, machine_name: String, repo_key: String, repo_name: String, rel_path: String, content: String, source_kind: String, remote_modified_at: Option<i64>, truncated: bool) -> Result<SavedRemotePlanMeta, String>`
    - `read_remote_plan_copy_cmd(target_kind: "cache" | "saved", custom_saved_dir: Option<String>, machine_id: String, repo_name: String, rel_path: String) -> Result<Option<RemotePlanLocalCopy>, String>`
    - `open_saved_plan_file_cmd(file_path: String, allowed_base_dir: String) -> Result<String, String>` (validates `file_path` canonicalizes inside `allowed_base_dir` and ends in `.md`, then opens via existing OS launcher pattern in `plans.rs`).
    - `reveal_saved_plan_folder_cmd(file_path: String, allowed_base_dir: String) -> Result<(), String>` (opens Explorer with `/select,` on Windows, `open -R` on macOS, or parent dir via `xdg-open` on Linux, using `hidden_command`).
  - Register new commands in `src-tauri/src/lib.rs`.
- [x] **Step 2.2 (Frontend IPC wrappers & runtime type guards):**
  - **Files:** [src/types/remote-jobs.ts](file:///C:/Github/RepoTracker/src/types/remote-jobs.ts), [src/lib/tauri-jobs.ts](file:///C:/Github/RepoTracker/src/lib/tauri-jobs.ts), [src/lib/tauri-cleanup.ts](file:///C:/Github/RepoTracker/src/lib/tauri-cleanup.ts) (or a new `src/lib/tauri-remote-plans.ts` to keep files concise)
  - Add `"read_plan_file"` to `RemoteJobAction` and pass `relPath` / `sourceWorktree` in `workerCreateRemoteJob`.
  - Add typed wrappers and runtime validators (`isSavedRemotePlanMeta`, `isRemotePlanLocalCopy`, `isReadPlanJobResult`) with zero `as` casts.
- [x] **Step 2.3 (Settings UI for `saved_files_dir`):**
  - **Files:** [src/components/settings/GeneralSettings.tsx](file:///C:/Github/RepoTracker/src/components/settings/GeneralSettings.tsx) (or extract a small `SavedFilesSettingsCard.tsx` if `GeneralSettings.tsx` approaches 300 lines)
  - Persist `saved_files_dir` in SQLite `app_config` via `getConfig` / `setConfig` (matching `handoff_dir`).
  - Show resolved default path (`Documents\RepoTracker\Files`), a native folder picker button (`@tauri-apps/plugin-dialog` `open({ directory: true })` matching `DirectorySettings.tsx`), a Reset to Default button, and a clear note that saved remote files are read-only copies.
- [x] **Step 2.4 (Remote fetch orchestration hook):**
  - **File (new):** `src/hooks/useRemotePlanFetch.ts`
  - Given an active `GroupedPlanItem` without a local clone:
    - Checks on selection whether a cached or saved local copy already exists (`read_remote_plan_copy_cmd`) and compares `remote_modified_at` vs `group.modifiedAt` to set an `isStale` flag.
    - Exposes `fetchAndView()` (uses fresh cache or fetches into cache and opens viewer), `saveLocally()` (fetches if needed, writes to `saved_files_dir`), `refreshCopy()`, `openSavedInApp()`, and `revealInFolder()`.
    - When queuing a `read_plan_file` job:
      - Selects target machine: prefers `group.primaryMachineId`, or falls back to an online machine in `group.machines` with remote actions enabled.
      - Polls `workerGetRemoteJob(jobId)` every 2 seconds up to 75 seconds (accounting for the 30s agent poll window), with a Cancel button that calls `workerCancelRemoteJob(jobId)` and aborts polling cleanly on unmount or plan switch.
      - Surfaces clear inline states: `"Waiting for <machine> agent..."`, `"Fetching plan..."`, `"Saved to ...\Files\..."`, or actionable errors (machine offline, remote actions disabled, repo redacted, file missing).
- [x] **Step 2.5 (Plans Inspector & Viewer modal updates):**
  - **Files:** [src/components/dashboard/PlanReviewActionBar.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanReviewActionBar.tsx), [src/components/dashboard/PlanInspector.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanInspector.tsx), [src/components/dashboard/PlanViewerModal.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanViewerModal.tsx), [src/components/dashboard/PlansView.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlansView.tsx)
  - In `PlanReviewActionBar.tsx`, replace the dead-end `"Clone locally to view..."` block with remote actions when `!canOpenLocal`:
    - Primary row: **View Plan** (fetches to cache and opens `PlanViewerModal`) and **Save Locally** (saves to `saved_files_dir`; switches to **Open in App** once saved).
    - Secondary status strip when saved: shows `"Saved copy (<machine>)"`, **Refresh**, **Folder**, and a subtle `"Newer on remote"` indicator if `group.modifiedAt > saved.remote_modified_at`.
    - During active fetch: shows progress text + **Cancel** button.
  - Allow double-click / row open in `PlansView.tsx` to open the viewer for remote plans too (triggering cached view or remote fetch).
  - In `PlanViewerModal.tsx`:
    - Support a `remoteCopy` prop alongside local `planRootPath`.
    - Display a read-only info banner (`"Read-only copy from <machine> · fetched <relative time>"`) with **Save Locally** (if only cached), **Open in App** (if saved), and **Refresh from Remote** buttons.
    - Keep local-only write buttons (`Mark Done`, `Superseded`, `Park`) and `Review in T3 Code` hidden when viewing a remote copy.

### Phase 3: Polish (GitHub API Fast Path, Multi-Host Selection, and CLI Parity)

- [x] **Step 3.1 (GitHub API fast path for committed plans):**
  - **Files:** [src-tauri/src/commands/github.rs](file:///C:/Github/RepoTracker/src-tauri/src/commands/github.rs), [src-tauri/src/lib.rs](file:///C:/Github/RepoTracker/src-tauri/src/lib.rs), `src/hooks/useRemotePlanFetch.ts`
  - Add Tauri command `fetch_github_plan_file_cmd(repo_key: String, rel_path: String, git_ref: Option<String>) -> Result<GitHubPlanFileContent, String>`:
    - Only runs when `repo_key` is a valid `owner/repo` slug and `rel_path` passes safe relative `.md` checks.
    - Calls `gh api -H "Accept: application/vnd.github.raw+json" "repos/{owner}/{repo}/contents/{encoded_path}"` (plus `?ref=...` when `sourceBranch` is known) via `hidden_command` with a 15s timeout and 512 KB cap.
  - In `useRemotePlanFetch.ts`:
    - When `!group.allUncommitted` and `repo_key` looks like `owner/repo`, attempt `fetch_github_plan_file_cmd` first (sub-second, works even when remote machine is offline).
    - On any 404 / auth / network miss, automatically fall back to the `read_plan_file` remote job and note the source (`GitHub` vs `<machine>`).
    - Add an explicit `"Fetch live from <machine>"` option in the Refresh menu when a user wants the exact working-tree copy from a remote host even for committed plans.
- [x] **Step 3.2 (Multi-host selector & CLI parity):**
  - When a remote plan exists on multiple machines (`group.machines.length > 1`), show which host will be queried (defaulting to newest `modifiedAt` online host) with a compact host selector if counts or timestamps differ.
  - Add `repotracker jobs trigger <machine> read-plan-file` support in [crates/repotracker-cli/src/agent_commands.rs](file:///C:/Github/RepoTracker/crates/repotracker-cli/src/agent_commands.rs) (optional, lightweight parity for debugging).
- [x] **Step 3.3 (Cache hygiene & OneDrive safety check):**
  - Automatically prune `remote-plan-cache` entries older than 14 days on desktop app startup (never pruning `saved_files_dir`).
  - Warn in Settings if a user picks a `saved_files_dir` inside an active `scan_directory` so saved copies do not pollute local scans.

### Phase 4: Ship (Verification, Worker Deploy, and Changelog)

- [x] **Step 4.1 (Tests & static checks):**
  - Worker unit tests in `worker/test/jobs.test.ts`: `read_plan_file` payload validation (accepts valid `.md`, rejects `..`, absolute paths, non-`.md`, control chars), larger result JSON cap (up to 384 KB) without premature truncation, and truncation fallback above cap.
  - Rust unit & integration tests in `crates/repotracker-core`:
    - `remote_plan_files.rs`: path sanitization, symlink/traversal rejection, atomic save + metadata index roundtrip, stale cache pruning.
    - `tests/remote_jobs_integration.rs`: `read_plan_file` job execution returning file text, refusing `redacted_repos`, refusing non-`.md` / traversal, handling missing repo or missing file cleanly, and capping large files with `truncated: true`.
  - Frontend tests (Vitest): runtime type guards, `useRemotePlanFetch` state transitions (GitHub fast path hit, fallback to remote job, poll completion, cancel cleanup, error handling), and `PlanReviewActionBar` / `PlanViewerModal` read-only rendering for remote copies.
  - Run full quality gates:
    - `cargo test --workspace` and `cargo clippy --workspace --all-targets -- -D warnings`
    - `pnpm --dir worker test` and `pnpm --dir worker typecheck` (plus Worker bundle evaluation check before deploy)
    - `pnpm vitest run`, `pnpm tsc --noEmit`, and `pnpm biome check .`
- [x] **Step 4.2 (Deploy & release checklist, pause for confirmation):**
  - Ask Brandon before running `wrangler deploy` (Worker changes must go live before desktop/CLI agents send or claim `read_plan_file` jobs; no D1 SQL migration is required since `remote_jobs` already stores `action`, `payload_json`, and `result_json` as text).
  - Verify existing enrolled remote agents (`repotracker-cli` / desktop) self-update or get updated so they recognize `read_plan_file` (older agents will cleanly fail the job with `"Unsupported remote job action 'read_plan_file'"`, which the UI should translate into a helpful `"Update RepoTracker on <machine> to enable remote plan reading"` hint).
  - Update `CHANGELOG.md` and bump version on release.

## Error Handling & Edge Cases

| Failure Mode | Handling & User Message |
|---|---|
| Remote machine is offline / agent not running | Worker returns warning or job expires; UI shows `"<machine> appears offline. Turn it on or run repotracker agent."` (and still succeeds immediately via GitHub fast path if committed and pushed). |
| Remote machine has `allow_remote_actions = false` | Worker/agent rejects job; UI shows `"Remote actions are disabled on <machine>. Enable them in Settings -> Worker & Privacy."` |
| Remote repo is in `redacted_repos` | Agent refuses `read_plan_file`; UI shows `"This repository is redacted on <machine> and cannot be fetched remotely."` |
| Older remote agent does not support `read_plan_file` | Agent returns `"Unsupported remote job action 'read_plan_file'"`; UI displays `"Update RepoTracker on <machine> to fetch remote plan files."` |
| Plan file exceeds 256 KB | Agent returns first 256 KB with `truncated: true`; viewer displays truncation banner noting partial remote preview. |
| File deleted or moved on remote since last scan | Agent returns file-not-found error; UI suggests running a remote rescan. |
| User switches selected plan or closes modal mid-fetch | Abort polling loop cleanly; optionally cancel pending job if user explicitly clicked Cancel. |
| `saved_files_dir` is unwritable (e.g., OneDrive locked or path removed) | Return clear OS error string from Tauri command; fall back gracefully without crashing and link to Settings. |

## Rollback Plan

- **No database migration required:** `remote_jobs` in Cloudflare D1 and `app_config` in local SQLite already support arbitrary action strings and key-value settings.
- Rolling back is a clean git revert of the Worker, Rust core, and frontend changes; any files already saved to `saved_files_dir` remain ordinary readable `.md` files on disk.

## Lessons Learned / Gotchas

- **Check control characters before `.trim()` on user-supplied paths:** In `worker/src/jobs_payload.ts`, calling `raw.trim()` before `hasControlChars()` silently stripped trailing `\n`/`\r` so `"tasks/plan.md\n"` passed validation until unit tests caught it. Always validate control characters on the raw input string first.
- **Keep per-action result caps distinct in `serializeResultCapped`:** Raising the global cap breaks existing 64 KB cap tests for `pull_safe`. Scoping the 384 KB cap specifically to `read_plan_file` preserves tight limits for other jobs while allowing up to 256 KB of Markdown plus JSON escaping.
- **OneDrive-safe atomic file saves:** Implemented temp-sibling write + rename with a brief `PermissionDenied` retry loop in `remote_plan_files.rs` to handle transient OneDrive file locks on Windows.
- [ ] Verify whether 384 KB JSON job results hit any Cloudflare Worker / D1 statement parameter size limits under realistic UTF-8 Markdown payloads after Worker deploy.
- [ ] Capture any cross-version agent compatibility gotchas once an older `repotracker` binary claims a `read_plan_file` job in production.
