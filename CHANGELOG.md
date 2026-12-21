# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [1.22.2.0] - 2026-12-21

### Fixed
- **Silent Windows Scheduled Task Scans (`repotrackerw`, `install-windows-task.ps1`)**:
  - Added a windowless `repotrackerw` binary target (`#![cfg_attr(windows, windows_subsystem = "windows")]`) sharing the `repotracker-cli` library so scheduled scans never pop open a Windows Terminal or console window.
  - Updated `scripts/install-windows-task.ps1` to prefer `repotrackerw.exe`, fall back to `conhost.exe --headless` when only `repotracker.exe` is present, and set `-MultipleInstances IgnoreNew`.
  - Included `repotrackerw.exe` in the Windows CLI GitHub Release archive.

### Changed
- Bumped workspace crates and Tauri app to `1.22.2` (`package.json` `1.22.2.0`); Worker remains on `1.21.0`.

## [1.22.1.0] - 2026-12-21

### Fixed
- **T3 Code Launch Fallback for Projects Without a Default Model (`t3_catalog.rs`, `t3_launcher.rs`)**:
  - Automatically falls back to T3 Code's global `defaultModelSelection` (or `fallbackModelSelection`) from `~/.t3/userdata/settings.json` when `t3 thread start` fails because a project has no per-project default model yet, and surfaces a clear message pointing to **Settings -> AI Launcher** if no default exists anywhere.
- **Settings & Workspace Bottom Clipping (`WorkspaceFrame.tsx`)**:
  - Removed `h-full` on the flex child inside `WorkspaceFrame` so Settings and workspace panels size to the exact remaining viewport height below `ViewIntroHeader` without clipping lower controls.

### Added
- **Detected T3 Default & Quick-Pick Model Selector (`AiLauncherSettings.tsx`, `tauri-t3.ts`)**:
  - Displays T3 Code's detected global default model and adds a quick-pick dropdown populated from T3 Code's local settings and model manifest, styled with `rt-sunken` and `rt-input` controls for clear contrast in dark and light themes.

### Changed
- Bumped workspace crates and Tauri app to `1.22.1` (`package.json` `1.22.1.0`); Worker remains on `1.21.0`.

## [1.22.0.0] - 2026-12-21

### Added
- **Home ("Today at a Glance") Landing Screen (`HomeView.tsx`, `HomeSummaryCard.tsx`, `HomeComputersStrip.tsx`, `HomeGuideCard.tsx`)**:
  - Summarizes safe vs. needs-care project updates, active plans and plans needing a check, waiting attention items, and connected computer status (or a clean single-computer status strip when Worker sync is off) with one-click navigation into every workspace.
  - Includes a collapsible, persisted "How RepoTracker works" guide (`home_guide_dismissed`) explaining the read-only scanning model.
- **Everyday vs. Advanced Mode Switch (`useExperienceMode.tsx`, `src/lib/ui-copy.ts`)**:
  - Added a persistent Experience Mode toggle (`ui_experience_mode`: `"everyday"` default or `"advanced"`) in the top bar and **Settings -> Appearance & Mode**, plus a configurable **Startup Screen** (`default_start_view`: `Home`, `Projects`, or `Plans`).
  - Everyday Mode translates developer jargon into plain English (`Projects`, `Updates`, `Attention`, `Computers`, `Unsaved Edits`, `Safe to Update`, `Save Local Edits First`, `Has Conflicts`, `Not Backed Up`, `Replaced`, `Pause`) while Advanced Mode reveals raw git verdicts, parser confidence, and all developer controls directly.
- **Guided Workspace Headers, Inline `?` Help Popovers, and Action Safety Cues (`ViewIntroHeader.tsx`, `HelpPopover.tsx`, `ActionSafetyBanner.tsx`)**:
  - Added concise plain-English headers and keyboard-accessible `?` help popovers across all workspaces.
  - Added explicit border, icon, and text safety banners (`Read-only`, `Safe update`, `Edits local file`, `Runs on <computer>`) above pull, plan, and remote machine actions so users know the impact of any button before clicking.
- **Progressive Disclosure with Zero Lost Functionality**:
  - Added a collapsible **More Filters** drawer in `PlansSliceRail.tsx` (auto-expanding whenever an advanced filter is active) and a **More Tools** menu (`PlansToolsMenu.tsx`) for Taxonomy and Repo Prep in Everyday Mode.
  - Reorganized **Settings** (`SettingsPanel.tsx`, `AppearanceSettings.tsx`, `GeneralSettings.tsx`) into **Everyday Settings** and a collapsible **Advanced & Developer** group, tucked SSH/handoff options behind an **Advanced options** disclosure in Everyday Mode, and removed the internal `"Zero-scroll pane"` badge.
  - Updated numeric shortcuts to `1` through `6` (`Home` through `Computers`) plus `,` (`Settings`) and synced `ShortcutsModal.tsx` with the active experience mode.

### Changed
- Bumped workspace crates and Tauri app to `1.22.0` (`package.json` `1.22.0.0`); Worker remains on `1.21.0`.

## [1.21.3.0] - 2026-12-20

### Added
- **Direct Local Plan Cleanup (`Archive` & `Delete`) with Git-Aware Guardrails**:
  - Added Rust core plan cleanup actions (`crates/repotracker-core/src/plan_cleanup.rs`: `inspect_local_plan_cleanup`, `archive_local_plan_file`, `delete_local_plan_file`) and Tauri commands (`inspect_plan_cleanup_cmd`, `archive_plan_file_cmd`, `delete_plan_file_cmd`) with strict relative `.md` path, symlink, and repo-boundary checks.
  - Added `PlanCleanupConfirmModal.tsx` showing per-file git recovery state (`committed_clean`, `committed_modified`, `staged_new`, `untracked`, `not_git`), requiring explicit confirmation before deleting untracked or modified plan files, and offering a one-click **Archive instead** option.
  - Added `Drop`, `Archive`, and `Delete` actions with descriptive tooltips to `PlanViewerModal.tsx` and `PlanInspector.tsx`.
  - Updated plan scanner (`crates/repotracker-core/src/probe_plans.rs`) to automatically skip `archive` subdirectories.
- **Closed Plans View, Hide Closed Toggle, and Bulk Plan Actions Everywhere**:
  - Added a **Closed** view (`done`, `superseded`, `dropped`, `parked`) and a **Hide closed** toggle (enabled by default in **All Plans**) in `PlansSliceRail.tsx` and `usePlansView.ts`.
  - Enabled row checkboxes, select-all, and the floating `PlansBulkActionBar.tsx` across all plan views (not only Triage mode) for bulk status updates, archiving, and deleting.

### Fixed
- Excluded `superseded` plans (alongside `done`, `dropped`, and `parked`) from `countDistinctOpenPlans` (`src/types/plans.ts`) and excluded closed plans from the **Open Only** view even when they have leftover unchecked checkboxes.

### Changed
- Bumped workspace crates and Tauri app to `1.21.3` (`package.json` `1.21.3.0`); Worker remains on `1.21.0`.

## [1.21.2.0] - 2026-12-19

### Fixed
- **Windows Case-Duplicate Local Repositories (`ll-g` / `LL-G`) and Stale Local Entries**:
  - Added automatic local SQLite deduplication (`src/lib/repo-dedup.ts`, `src/lib/repo-reconcile.ts`) that runs on app launch (`loadRepos`) and scan upsert, merging duplicate rows sharing the same normalized Windows path (case-insensitive) or normalized GitHub URL while preserving `user_meta` (notes, pins, dev ports), `repo_tag`, and `scan_result` history.
  - Updated local repo upsert to match existing rows by normalized path key, reclaim orphaned renamed folders by normalized remote URL, upgrade existing GitHub-only rows when cloned locally, and detach or prune stale local folders no longer present on disk.
  - Deduplicated scan directories, discovered repo paths, and exclusions in `scan_directories_sequential` (`src-tauri/src/commands/scan.rs`) using Windows case-insensitive / POSIX case-preserving path normalization.

### Changed
- Bumped workspace crates and Tauri app to `1.21.2` (`package.json` `1.21.2.0`); Worker remains on `1.21.0`.

## [1.21.1.0] - 2026-12-19

### Added
- **Visual Plan Views in `PlanViewerModal` (`Visual` Tab)**:
  - Added a **Visual** tab alongside `Rendered` (default) and `Raw` inside `PlanViewerModal`, working identically for both local clones and read-only remote plan copies, with persisted preferences (`plan_viewer_mode`, `plan_visual_layout`, `plan_board_grouping` in `src/hooks/useConfig.ts`).
  - Added a unified client-side visual plan model (`src/lib/plan-visual-sections.ts`, `src/lib/plan-visual-model.ts`) that merges `evaluatedPhases` repo evidence (`from pr`, `from commit`, `from changelog`, `file exists`) with live Markdown parsing (`Phase`, `Step`, `Stage`, `Milestone`, `Part`, `Wave`, `Sprint`, status tables, and heading-based fallback).
  - Added four visual layouts: **Timeline** (`PlanVisualTimeline.tsx`, vertical roadmap stepper), **Pipeline** (`PlanVisualPipeline.tsx` + `PlanProgressRing.tsx`, horizontal connected stage cards with detail panel), **Board** (`PlanVisualBoard.tsx`, 4 status columns with **By Phase**, **By Step**, and **By Task** grouping), and **Focus** (`PlanVisualFocus.tsx`, overall progress ring, clickable segmented phase bar, and Current Focus spotlight).
  - Completed items remain clearly marked and visible with strikethrough and green checks (plus an optional `Open only` filter toggle).
  - Added deterministic Markdown heading anchors (`slugifyHeadingId` in `src/lib/markdown.ts`, `highlightAnchorId` in `MarkdownView.tsx`) so clicking **Markdown** / **View in Markdown** on any visual stage jumps straight to that heading in `Rendered` view.

### Changed
- Bumped workspace crates and Tauri app to `1.21.1` (`package.json` `1.21.1.0`); Worker remains on `1.21.0`.

## [1.21.0.0] - 2026-12-19

### Added
- **Remote Plan Fetch, Cached Viewing, and Local Save**:
  - Added `read_plan_file` remote job action in the Cloudflare Worker (`worker/src/jobs_types.ts`, `worker/src/jobs_payload.ts`, `worker/src/jobs.ts`, `worker/src/jobs_lifecycle.ts`) with strict relative `.md` path and worktree hint validation plus a 384 KB JSON result cap.
  - Added Rust core `read_plan_file` job executor (`crates/repotracker-core/src/job_executor_plan.rs`, `crates/repotracker-core/src/plan_actions.rs`) enforcing `redacted_repos`, `counts_only`, discovered-plan matching, secondary worktree verification, symlink/traversal blocks, and a 256 KB read cap.
  - Added local remote-plan storage (`crates/repotracker-core/src/remote_plan_files.rs`) with default `Documents/RepoTracker/Files` and app cache directories, OneDrive-safe atomic `.tmp` saves, metadata `index.json` tracking, 14-day startup cache pruning, and scan-root overlap warnings.
  - Added Tauri commands (`get_default_saved_files_dir_cmd`, `check_saved_files_dir_warning_cmd`, `save_remote_plan_copy_cmd`, `read_remote_plan_copy_cmd`, `open_saved_plan_file_cmd`, `reveal_saved_plan_folder_cmd`, and `fetch_github_plan_file_cmd` fast path via `gh api`) using `spawn_blocking` and `hidden_command`.
  - Added **Saved remote files folder** setting in **Settings -> General** (`SavedFilesSettingsCard.tsx`) with native folder picker, reset to default, and scan-root overlap warnings.
  - Replaced the remote-plan clone dead-end in `PlanInspector` and `PlanViewerModal` with **View Plan**, **Save Locally**, **Open in App**, **Folder**, **Refresh from Remote**, **Live from \<host\>**, multi-host selection, stale-copy detection, and read-only banners (`useRemotePlanFetch.ts`, `RemotePlanActionBar.tsx`, `RemotePlanViewerBanner.tsx`).
  - Added `repotracker jobs trigger --action read-plan-file --repo-key <KEY> --rel-path <PATH.md>` CLI parity (`crates/repotracker-cli/src/main.rs`, `crates/repotracker-cli/src/agent_commands.rs`).

### Changed
- Bumped workspace crates, Tauri app, Cloudflare Worker, and MCP server to `1.21.0` (`package.json` `1.21.0.0`).

## [1.20.0.0] - 2026-12-19

### Added
- **One-Command Cloudflare Worker Bootstrap (`pnpm --dir worker run setup`)**: Added `scripts/setup-worker.mjs` and `worker/wrangler.toml.example` (gitignoring local `worker/wrangler.toml`) to create D1, apply migrations, deploy the Worker, and mint an initial 60-minute pairing code. On fresh deployments with no admin machines and no static `ADMIN_MACHINE_IDS`, the first paired machine is automatically promoted to `admin`.
- **Upgraded First-Time Setup Wizard**: Added environment preflight checks (`git`, `gh`, optional `t3`, OS hostname via `check_environment_status`), a **Single Machine (Local Only)** vs. **Multi-Machine Sync** mode selector on Step 1, a **Deploy New Worker** guide tab inside `StepWorker`, CLI config syncing (`sync_scanner_setup_config`), and a **Run Setup Wizard** button in **Settings -> General**.
- **Configurable Personal GitHub Owners**: Added `personal_owners` to `AppScannerConfig`, `ProbeOptions`, SQLite config, and **Settings -> General**, automatically populated from the detected `gh` username so Repo Prep classifies personal vs. shared-org repos accurately for any user.
- **Cross-Platform CLI Release Assets & Self-Hosting Guide**: Expanded `.github/workflows/release.yml` to build and attach `repotracker` CLI archives for Linux x64, Windows x64, and macOS (arm64/x64) alongside the signed Windows NSIS installer, and added `docs/self-hosting.md`.

### Changed
- **Removed Hardcoded Personal Setup Defaults**: Removed hardcoded personal machine names (`Colt-Shine`, `Pendragon`), Cloudflare account/D1 IDs, personal GitHub owner (`wellforce-brandon`), personal Worker URLs, and author-specific references across Worker auth, Rust prep scan/handoffs, desktop UI/settings, `scripts/rotate-token.ps1`, `skills/`, `docs/agent-review.md`, `README.md`, and `LICENSE`. The SSH remote tab now appears only when an SSH host is explicitly configured.
- Bumped workspace crates, Tauri app, and Cloudflare Worker to `1.20.0` (`package.json` `1.20.0.0`).

## [1.19.2.0] - 2026-12-19

### Added
- **Built-in Plan Markdown Viewer (`View Plan` / Double-Click Row)**: Added `read_plan_file_cmd` (`crates/repotracker-core/src/plan_actions.rs`, `src-tauri/src/commands/plans.rs`), a zero-dependency React Markdown parser and renderer (`src/lib/markdown.ts`, `src/components/ui/MarkdownView.tsx`), and `PlanViewerModal` (`src/components/dashboard/PlanViewerModal.tsx`, `src/hooks/usePlanFileContent.ts`) with Rendered/Raw toggle, frontmatter header, Copy Path, and quick status actions (`Mark Done`, `Superseded`, `Park`).
- **Open Plan in Default Markdown App (`Open in App`)**: Added `open_plan_file_cmd` to validate local Markdown plan paths inside the repo or local worktree and open them in the OS default handler (such as Typora on Windows).
- **Review Plan in T3 Code (`Review in T3 Code`)**: Added `plan-review-handoff.ts`, `usePlanReviewLaunch.ts`, and `PlanReviewActionBar.tsx` to launch a T3 Code thread pre-loaded with an audit-vs-codebase prompt, inline thread link, and copy-prompt fallback.
- **Graceful Update Restart Modal & Deferred Install**: Added `UpdateRestartModal` (`src/components/dashboard/UpdateRestartModal.tsx`), staged download/install flow (`src-tauri/src/commands/self_update.rs`, `src/hooks/useUpdater.ts`), countdown/delay/postpone controls, and topbar `Restart for vX.Y.Z` button (`src/components/dashboard/WorkspaceTopbar.tsx`).

### Changed
- Bumped workspace crates and Tauri app (`1.19.2` / `1.19.2.0`); Worker remains on `1.18.1`.

### Fixed
- **V2 Appearance & Inspector Layout Polish**: Fixed card wrapping, alignment, and text truncation in `AppearanceSettings.tsx`, `RepoInspectorInfoTab.tsx`, and `src/styles/tokens.css`, and added `dismissOnBackdrop` / `disableClose` support to `V2Modal.tsx`.

## [1.19.1.0] - 2026-12-19

### Added
- **Enforce Auto-Update Toggle (`Settings > Updates`)**: Added opt-in **Enforce Auto-Update** preference (`enforce_auto_update` persisted in SQLite and `localStorage`) that checks GitHub Releases on launch and every 15 minutes, automatically downloads and installs signed updates, and restarts RepoTracker (`src/hooks/useUpdater.ts`, `src/components/settings/UpdateSettings.tsx`, `src/hooks/useConfig.ts`). Added `shouldAutoInstallUpdate` guard (`src/lib/updater-format.ts`) with unit tests to prevent retry loops or overlapping installs, and added installing state text in `ActivityBar.tsx`.
- **CLI Self-Update Job Trigger**: Added `self-update` / `self_update` and `--check-only` support to `repotracker jobs trigger` (`crates/repotracker-cli/src/main.rs`, `crates/repotracker-cli/src/agent_commands.rs`).

### Changed
- Bumped workspace crates and Tauri app (`1.19.1` / `1.19.1.0`); Worker remains on `1.18.1`.

### Fixed
- **Remote `self_update` Job Types & Banner Rendering**: Added `"self_update"` runtime action validation, `check_only` payload forwarding, and `RemoteSelfUpdateResult` parsing (`src/types/remote-jobs.ts`, `src/lib/tauri-jobs.ts`), plus human-readable update check/self-update labels and progress/result summaries in `useRemoteJobs` and `RemotePullJobsBanner` with unit tests (`src/types/remote-jobs.test.ts`, `src/components/dashboard/RemotePullJobsBanner.test.tsx`).

## [1.19.0.0] - 2026-12-19

### Added
- **TCG v2 Design System & Theme Controls**: Added 5 palettes (`nightfall`, `graphite`, `daylight`, `solarized-dark`, `solarized-light`) plus `system` auto-matching, 6 OKLCH accents (`mint`, `blue`, `amber`, `violet`, `coral`, `slate`), `roomy` / `compact` desktop row density, Google Fonts (`Geist`, `Geist Mono`, `Instrument Serif`) with pre-paint bootstrap (`index.html`, `src/styles/palettes.css`, `src/styles/tokens.css`, `src/hooks/useTheme.ts`), and automated WCAG AA (`>= 4.5:1`) contrast guard test (`src/styles/palettes-contrast.test.ts`)
- **Zero-Scroll Pagination & Shared v2 Primitives**: Added `src/lib/pagination.ts` (with unit tests), `src/hooks/usePagedTable.ts` (`ResizeObserver`-driven row fit + throttled wheel paging), `src/lib/keyboard.ts`, and reusable `PagerFooter`, `V2Modal`, `WorkspaceFrame`, and `ShortcutsModal` components
- **Option C Top Workspace Tabs & Keyboard Navigation**: Added `WorkspaceTopbar` (5 top workflow tabs, collapsible left rail toggle `[`, Settings with update dot, shortcuts `?`) and single-key shortcuts (`1` to `5`, `,`, `[`, `P`, `/`, `?`, `ArrowUp`/`ArrowDown`, `ArrowLeft`/`ArrowRight`, `Shift+ArrowLeft/Right`) in `DashboardShell`
- **3-Zone Workspaces & Docked Inspectors (100% Feature Parity)**:
  - **Repos & Compare**: Collapsible `ReposSliceRail` (machines + status views), paged `RepoTable` with `+N` column turning and named page keys, paged `CompareTable`, and 4-tab docked `RepoInspector` (`Info`, `Pull`, `Git`, `Notes`) replacing the overlay drawer
  - **Pull Review**: `PullReviewSliceRail`, paged `PullReviewTable`, floating batch safe fast-forward bar, `PullReviewInspector`, and `usePullReviewState` hook
  - **Plans**: `PlansSliceRail`, paged `PlansTable`, and docked `PlanInspector` with phase tree modal expansion, overlap alerts, status/tag write actions, Repo Prep, and Taxonomy
  - **Radar**: `RadarSliceRail`, paged `RadarTable`, and docked `RadarInspector` with snooze/unsnooze and jump-to-repo actions
  - **Machines**: 2-pane paged `MachinesTable` + `MachineInspector` with pairing codes inside a `V2Modal`
  - **Settings**: 9-category left rail with single-screen panes, new `AppearanceSettings`, 2-column `GeneralSettings`, and `WorkerSettings` modals for pairing and redacted repos (`WorkerSettingsModals`)

### Changed
- Restyled `AddMachineModal`, `PlanStatusConfirmModal`, `WriteTagsConfirmModal`, `PrepModal`, `TaxonomyModal`, `OverlapClusterDrawer`, `StatusBadge`, `SyncScreen`, and `WizardShell` onto v2 depth tokens and modal chrome
- Removed 9 superseded zero-reference components (`DashboardSidebar`, `DashboardHeader`, `DashboardRemoteBody`, `RepoDetailDrawer`, `MachineCard`, `CompareToolbar`, `PlansToolbar`, `PlansTagFilterBar`, `PlanRow`)
- Bumped workspace crates and Tauri app (`1.19.0` / `1.19.0.0`); Worker remains on `1.18.1`

## [1.18.1.0] - 2026-12-19

### Added
- **Remote Self-Update MCP Tool (`request_remote_update`)**: Added `self_update` remote job action (`worker/src/jobs_types.ts`) and write-scoped MCP tool `request_remote_update(machine_id, check_only?, ttl_minutes?)` (`worker/src/mcp_job_tools.ts`, 57 MCP tools total: 33 read-only, 24 write/admin)
- **Desktop Auto-Update Job Executor**: Added `src-tauri/src/commands/self_update.rs` wired into `worker_jobs.rs` so paired desktop machines (e.g. Colt-Shine) check GitHub Releases via `tauri-plugin-updater`, download the signed bundle, complete the D1 job before installing, and restart automatically
- **CLI Self-Update Job Executor**: Added `crates/repotracker-core/src/self_update.rs` wired into `job_executor.rs` and `agent_commands.rs` so Linux CLI daemons (e.g. Pendragon) safely verify a clean `main` RepoTracker checkout, fast-forward pull, rebuild `repotracker-cli` in release mode, atomically replace the binary, and restart the systemd user service after reporting job completion

### Changed
- Bumped workspace crates, Tauri app (`1.18.1` / `1.18.1.0`), Worker (`1.18.1`), and MCP server version (`1.18.1`)

## [1.18.0.0] - 2026-12-19

### Added
- **Phase 1: Core Plan Tracking & PR Checks**: Raised per-repo plan cap to 500 sorted newest-first (`plans_truncated`), expanded default plan globs (`tasks/`, `plans/`, `planning/`, `docs/plans/`, `.claude/plans/`, root `TODO/ROADMAP/BACKLOG/IDEAS/NEXT.md`), added secondary worktree plan scanning (`source_branch`, `source_worktree`), normalized repo aliases across scanner/Worker/GitHub GraphQL redirects (`repo_aliases`), added YAML frontmatter & `Status:` fallback parsing, expanded checkboxes (`1.`, `+`, `[~]`, `[/]`), `CHANGELOG.md` extraction, Worker status inference, `-plan`/`-spec`/`-handoff` family grouping, MCP `get_plan` + `list_plans` filters + `stale_plan` attention + `plan_appeared`/`plan_done` in `list_changes`, desktop-confirmed `Mark done`/`Park`/`Drop` + **Triage** mode, PR checks permission/context inspection (`none` vs `unknown`), and bot PR grouping (`0009_plan_tracking.sql`)
- **Phase 2: Phase-Aware Plan Tracking**: Added Rust phase-tree parser (`probe_plans_phases.rs`) handling `Phase`/`Step`/`Stage`/`Milestone`/`Part`/`Wave`/`Sprint`, dotted sub-phases, status tables, strikethrough/check-mark items, Deferred sections, and `named_file_exists` hints; Worker rollup & evidence (`plan_phases.ts`, `plans_progress.ts`); MCP `get_plan_progress`, `list_open_items`, `stuck_in_phase_days` filter, `phase_complete` events, and `stalled_phase` attention; Desktop progress bars, evidence badges, and expandable `PlanPhaseTree`
- **Phase 3: Prep Repos, Convention Pack v1 & Health Score**: Added pure-Rust `.repotracker/config.yml` parser and desktop `repo_overrides` (`local_only`, `counts_only`), versioned `conventions/v1/` pack synced with `claude-code-bootstrap`, read-only `repotracker prep scan|handoff|verify` CLI (unit coverage, duplicates, seeded contradiction checks), Worker D1 prep states (`0010_prep_and_privacy.sql`), scan-confirmed completion + key-question checks, 0-100 convention health score + fixes, guided Desktop **Prep Repos** modal (`PrepModal.tsx`) with **Send to T3 Code** / **Copy handoff** / **Local-only** / **Upgrade** / **Remove**, and plan privacy/identity (`plan_id`, `plan_parser_version`)
- **Phase 4: MCP-First AI Topic Tags & Taxonomy**: Added D1 tag taxonomy tables (`0011_plan_tags.sql`) seeded with 9 v1 categories, deterministic local Rust keyword tagger (`probe_plans_tags.rs`) + `content_hash` + frontmatter `tags:` parser, hash-keyed MCP review queue (`list_plans_needing_review`, `get_plan_for_review`, `list_tags`, `list_tag_suggestions`, `set_plan_tags`, `set_plan_tag`, `set_plan_status`, `mark_reviewed`), precedence (`frontmatter > manual > AI > keyword`) with sticky manual tags and stale-hash guard, proposal governance with caps and merge suggestions, Desktop tag chips, multi-select tag filters, `Needs review` filter, **Taxonomy** modal (`TaxonomyModal.tsx`), and confirmed per-file **Write tags** frontmatter write-back
- **Phase 5: MCP-First Overlap Detection & Agent Runbook**: Added D1 overlap & dismissal tables (`0012_plan_overlaps.sql`), text-similarity plan & phase-level candidate finder (default threshold `0.82`, same-repo or same-owner shared-category prefilter), cluster joining, dismissal/snooze resurface guard, MCP tools (`list_overlap_candidates`, `list_overlaps`, `get_overlap_cluster`, `find_similar_plans`, `record_overlap`, `dismiss_overlap`, `resolve_overlap`), Desktop `OverlapClusterDrawer.tsx` with side-by-side phase alignment and confirmed **Mark superseded** / **Merge into newest** / **Not a duplicate** / **Snooze 30d**, and `docs/agent-review.md` runbook

### Changed
- Bumped workspace crates, Tauri app (`1.18.0` / `1.18.0.0`), Worker (`1.18.0`), and MCP server version (`1.18.0`, 56 tools total: 33 read-only, 23 write/admin)

## [1.17.3.0] - 2026-12-19

### Changed
- **Pull Review Remote Rescan Triggering**: Updated Pull Review's **Fetch & Recheck All** button (`PullReviewView.tsx`, `src/lib/pull-review-recheck.ts`) to respect the active machine filter: `All machines` runs local fetch and queues remote `rescan` (`fetch: true`) jobs on all eligible paired machines with per-machine failure isolation; filtering to the local machine runs local fetch only; filtering to a specific remote machine skips local fetch and queues a remote rescan for that machine
- **Multi-Machine Remote Rescan Progress & Reload**: Updated `useRemoteJobs.ts` and `RemotePullJobsBanner.tsx` to preserve offline warnings across multi-machine rescan batches, label fetch rescans as `Remote fetch & rescan`, keep button busy/disabled state clean while queuing, and reload snapshots on `succeeded`, `partial`, `failed`, and `completed_late` completions
- Bumped workspace crates and Tauri app (`1.17.3` / `1.17.3.0`); Worker remains on `1.17.1`

## [1.17.2.0] - 2026-12-18

### Fixed
- **T3 Code Auto-Project Registration Matcher**: Updated `is_missing_project_error` in `crates/repotracker-core/src/t3_launcher.rs` to also match `"no t3 code project"` and `"project matches"`, inspect combined `stderr` + `stdout` before auto-running `t3 project add <repo_path>`, and fall back to `stdout` when reporting registration errors, with unit tests in `crates/repotracker-core/tests/t3_launcher_integration.rs`

### Changed
- **Plans Column Layout & Machine Pill Styling**: Separated `Plan`, `Repository`, `Machines`, and `Tasks` into dedicated aligned columns with a sticky header (`PlanRow.tsx`, `PlansView.tsx`), styled repository tags as bordered monospace chips with `IconFolder`, and gave machine pills a distinct rounded-full primary-tinted look with blue `IconServer` across Plans and Pull Review (`PullReviewRow.tsx`)
- Bumped workspace crates and Tauri app (`1.17.2` / `1.17.2.0`); Worker remains on `1.17.1`

## [1.17.1.0] - 2026-12-18

### Added
- **Cross-Machine Plan Deduplication (Desktop UI & MCP)**: Grouped duplicate plans across machines by normalized `repo_key` and lowercased forward-slash `path` in the Desktop Plans view (`PlanRow.tsx`, `src/types/plans.ts`), showing one line item with clickable badges for every machine where the plan lives, `(openTasks)` counts when diverged, and warning tints for uncommitted copies. Updated the sidebar badge (`DashboardShell.tsx`) to count distinct open non-handoff plans across all machines
- **Worker & MCP `list_plans` Deduplication**: Added `deduplicatePlanItems` and optional `deduplicate` support to `GET /v1/plans` (default `false` for backward compatibility with older desktop clients). Updated MCP `list_plans` to deduplicate across machines by default with `machines`, `machine_details`, `counts_differ`, `has_uncommitted`, and `raw_machine_entries` summary metadata (pass `deduplicate: false` for raw per-machine rows)

### Fixed
- **Plans Pagination in Rust Core**: Updated `fetch_plans` in `crates/repotracker-core/src/worker_snooze.rs` to follow `next_cursor` across pages (up to 25 pages with a duplicate-cursor guard) so plan copies past item 200 are never truncated

### Changed
- Bumped workspace crates, Tauri app (`1.17.1` / `1.17.1.0`), Worker metadata (`1.17.1`), and MCP server version (`1.17.1`, 33 tools total unchanged)

## [1.17.0.0] - 2026-12-18

### Added
- **One-Click T3 Code Handoff Launcher (Colt-Shine + Pendragon)**: Added `crates/repotracker-core/src/t3_launcher.rs` (auto-detecting `T3_BIN`, `~/.t3/bin`, `PATH`, and newest `~/.t3/runtime/versions/*/t3` so Pendragon works without `PATH` changes), CLI `repotracker t3 status [--json]`, Tauri IPC commands `detect_t3_launcher_cmd` and `launch_t3_handoff_cmd`, and **Settings -> AI Launcher** (`AiLauncherSettings.tsx`) for detected `t3` status, auto-save toggle, and optional paired Provider/Model override
- **Remote `launch_t3_handoff` Job Action & MCP Tool (33 Tools Total)**: Extended `remote_jobs` allowlist with `launch_t3_handoff` (strict payload validation for `repo_key`, `title`, `handoff_dir`, `save_handoff_file`, `provider`, `model`, zero D1 migration needed); target machine builds the fresh handoff locally inside configured `scan_roots` and returns the thread link. Registered write-scope MCP tool `request_remote_t3_handoff`
- **`Run in T3 Code` UI Buttons & Thread Links**: Added **`Run in T3 Code`** next to **`AI handoff to resolve`** in Pull Review rows (`PullReviewRow.tsx`) and Repo Detail Drawer (`PullHandoffBar.tsx`), plus live progress and clickable **`Open in T3 Code`** links in `RemotePullJobsBanner.tsx`

### Changed
- Bumped workspace crates, Tauri app (`1.17.0` / `1.17.0.0`), Worker metadata (`1.17.0`), and MCP server version (`1.17.0`, 33 tools total: 19 read-only, 14 write/admin)

## [1.16.0.0] - 2026-12-18

### Added
- **Plans View & `list_plans` MCP Tool**: Added `probe_plans.rs` scanning tracked and untracked Markdown files in `tasks/` and `plans/` for title, open `- [ ]` count, done `- [x]` count, committed status, modified time, and handoff tagging; added `GET /v1/plans`, read-only MCP tool `list_plans`, CLI `repotracker plans`, and the top-level **Plans** view in the desktop app
- **Attention Snooze / Acknowledge & Radar Change Feed (`0008_snooze_and_plans.sql`)**: Added `attention_snoozes` table, `GET /v1/attention/snoozes`, `POST /v1/attention/snooze`, `DELETE /v1/attention/snooze`, MCP tools `list_snoozes` (`read`), `snooze_attention` (`write`), and `unsnooze_attention` (`write`), inline Radar snooze/unsnooze controls, and a collapsible 24h/7d Recent Radar Changes banner backed by `GET /v1/attention/changes`
- **Stash Previews & SHA-Guarded Drop**: Extended `StashEntry` with commit SHA, file/line numstat counts, and capped touched-file previews (redacted on redacted repos); added `inspect_stash` and SHA-verified `drop_stash` in `cleanup_actions.rs`, CLI `repotracker cleanup inspect-stash` / `drop-stash`, and inline Preview + confirmed Drop in `RepoStashesSection`
- **Agent Worktree Triage & Guarded Local Cleanup**: Added `ahead_of_default` and `agent_kind` (`claude`, `codex`, `agent`) to `WorktreeState`, bucket filters (`safe_to_remove`, `unique_commits`, `dirty`) on `list_worktrees` and `RepoWorktreesSection`, copyable cleanup commands for remote repos, confirmed single/batch removal of clean merged or prunable worktrees (`git worktree remove` / `prune` + optional `git branch -d`), confirmed local merged branch deletion in `RepoBranchesSection`, and CLI `repotracker cleanup worktrees` / `delete-branch`
- **Opt-In Per-Repo Scheduled Light Fetch**: Added `auto_fetch_repos` and `auto_fetch_interval_hours` (default 24h) to `AppScannerConfig` using `.git/FETCH_HEAD` mtime checks, CLI `repotracker config add-auto-fetch` / `remove-auto-fetch` / `set`, `AutoFetchSettingsSection` in Settings, and a per-repo **Auto-fetch** badge in `RepoDetailDrawer`

### Changed
- Bumped workspace crates, Tauri app (`1.16.0` / `1.16.0.0`), Worker metadata (`1.16.0`), and MCP server version (`1.16.0`, 32 tools total: 19 read-only, 13 write/admin)
- Extracted `DashboardMainContent.tsx`, `RadarItemRow.tsx`, `WorktreeItemRow.tsx`, and `RepoDrawerMetaBadges.tsx` so every React component stays under 300 lines

## [1.15.0.0] - 2026-12-18

### Added
- **Per-Machine Job Policy & Admin Scoping (`0005_jobs_hardening_and_attention_history.sql`)**: Added `accept_jobs_from` (`"any"`, `"mcp_only"`, or machine ID allowlist) enforced on job create and cancel (machines can always cancel their own jobs), plus `role` (`admin` vs `member`, promoting `colt-shine` to `admin`) so member machines cannot call fleet admin routes or edit peer policies
- **Remote Job Heartbeats & Late Completion (`lease_expires_at`)**: Added `POST /v1/jobs/:job_id/heartbeat` and a 60s background heartbeat in both the CLI agent and Tauri background agent, plus `completed_late` status so late results are stored instead of discarded
- **Attention History & Delta Tool (`list_changes`, 28 MCP Tools)**: Added `first_seen_at` and `resolved_at` with diffed upserts in `attention.ts`, filtered active queries by `resolved_at IS NULL`, added 30-day retention pruning of resolved rows, exposed `GET /v1/attention/changes`, and added read-only MCP tool `list_changes(since)`
- **GitHub App PR Sync Ready (`0006_github_sync_status.sql`)**: Added `worker/src/github_app.ts` (RS256 WebCrypto JWT with PKCS#1 to PKCS#8 DER wrapper and per-owner installation token caching), batched GraphQL PR sync in `worker/src/github_sync.ts` to eliminate subrequest starvation, and `github_sync_missing` attention items (falls back cleanly to `GITHUB_TOKEN` until App secrets are configured)
- **Managed D1 Machine Tokens & Scoped MCP Tokens (`0007_token_auth_and_mcp_scopes.sql`)**: Added one-time `POST /v1/auth/exchange` with automatic client exchange (preferring managed local store over `REPOTRACKER_TOKEN`), direct Linux `~/.config/repotracker/credentials` loading with strict mode `0600` and UID checks, D1-managed `read` vs `write` `mcp_tokens` (CRUD UI in Settings), and an in-app 401 `AuthRepairBanner`

### Fixed
- **D1 Token Lockout Bug (`worker/src/auth.ts`)**: Removed the early `return null` when `MACHINE_TOKENS_JSON` is empty so D1 `machine_tokens` always authenticate even after retiring static env tokens
- **Remote Job Correctness**: Fixed `pull_safe` reporting (`failed` when all repos errored, `partial` when mixed, `succeeded` only when zero errors), rejected unknown stored D1 actions instead of coercing to `pull_safe`, rejected `agent_never_seen` targets with `409`, switched UTF-8 result capping to byte length, and removed D1 writes from `GET /v1/jobs`, `GET /v1/jobs/:id`, and `list_remote_jobs` via pure read projection

### Changed
- Bumped workspace crates, Tauri app (`1.15.0` / `1.15.0.0`), Worker metadata (`1.15.0`), and MCP server version (`1.15.0`); updated skills docs and kept `ALLOW_STATIC_TOKENS = "true"` during the cutover grace period

## [1.14.1.0] - 2026-12-18

### Fixed
- **Duplicate `All` View Cards for `remote_only` Repos**: `effectiveCompareKey()` in `src/types/compare.ts` now normalizes `githubUrl` (falling back to `cloneUrl`) before `local:<machine>:<name>`, so uncloned GitHub-only rows merge into the same card as clones on other machines instead of showing duplicate cards with false `absent on <machine>` labels
- **False Diffs for Uncloned Repos**: `buildCompareGroups()` now computes `missingMachines`, branch, SHA, unpushed, dirty, and stash diffs from cloned entries only, so purely uncloned `remote_only` rows stay out of `Differences` and a single-clone repo paired with a `remote_only` row no longer triggers a bogus `branch differs` tag

### Added
- **Clearer `GitHub only` Toggle & `Pinned (N)` Filter on `All` View**: Updated `CompareView` toggle text to show explicit state (`GitHub only: Hidden (N)` vs `GitHub only: Shown (N)`), added matching `Pinned (N)` filter button to `All`, and preferred a cloned entry when toggling a group pin

## [1.14.0.0] - 2026-12-18

### Added
- **Cross-Machine Synced Pinned Repos (`0004_pinned_repos.sql`)**: Added D1 `pinned_repos` table, Worker REST routes (`GET/POST/DELETE /v1/pins`), Rust core client (`worker_pins.rs`), CLI `repotracker pins list|add|remove`, Tauri commands (`worker_pins.rs`), and background reconciliation in `usePinnedRepos` so pins sync across the Desktop App, CLI, and Claude MCP
- **Full MCP `pinned_only` Parity (27 Tools Total)**: Added `list_pinned_repos`, `pin_repo`, and `unpin_repo` (`worker/src/mcp_pin_tools.ts`), added `pinned_only` filtering to `get_overview`, `list_attention`, `list_repos`, `list_worktrees`, `list_stashes`, `compare_machines`, `list_prs`, `review_pull_safety`, and `request_remote_pull_safe` (plus REST `?pinned_only=true` on `/v1/repos`, `/v1/attention`, and `/v1/pull-safety`), and included `pinned: boolean` with pinned-first ordering on list responses

### Changed
- Bumped workspace crates, Tauri app (`1.14.0` / `1.14.0.0`), Worker metadata (`1.14.0`), and MCP server version (`1.14.0`) and updated MCP skills docs

## [1.13.1.0] - 2026-12-18

### Added
- **Hide GitHub-only Toggle on `All` View**: Added **`Hide GitHub only (N)`** filter toggle in `CompareView` (defaulting to on, persisted in `localStorage`) using `countGithubOnlyRepos` and `filterMachinesForCompare` so uncloned `remote_only` entries stay out of diff counts while cloned copies on other machines remain visible
- **Pin / Favorite Repos to Top**: Added shared `usePinnedRepos` store (`localStorage` + SQLite `pinned_repos` config) and reusable `PinRepoButton` across `RepoTable` (leading star column, row tint, and **`Pinned (N)`** quick filter), `CompareView` (card header star and pinned-first ordering), and `RepoDetailDrawer`

### Changed
- Extracted `src/components/dashboard/repo-table-columns.tsx` to keep `RepoTable.tsx` strictly under 300 lines
- Bumped workspace crates and Tauri desktop app to `1.13.1` / `1.13.1.0` (Worker and CLI remain protocol-compatible at `1.13.0`)

## [1.13.0.0] - 2026-12-18

### Added
- **Cross-Machine Remote Actions (`remote_jobs` Queue & 30s Agent Poll)**: Added D1 migration `0003_remote_jobs.sql`, Worker domain/routes (`jobs_types.ts`, `jobs.ts`, `jobs_routes.ts`), and strict allowlist execution (`pull_safe` with live safety re-check and `--ff-only`, plus `rescan`) with per-machine opt-in (`allow_remote_actions`, default `false`), atomic claiming, 5-minute throttled heartbeats, 15-minute TTL expiry, and 14-day cron pruning
- **4 New MCP Tools (24 Total)**: Added `request_remote_pull_safe`, `request_remote_rescan`, `list_remote_jobs`, and `cancel_remote_job` in `worker/src/mcp_job_tools.ts`
- **Rust Core, CLI Agent, & Tauri Background Poller**: Added `worker_jobs.rs`, `job_executor.rs`, CLI `repotracker agent run [--interval-secs 30] [--once]`, `repotracker jobs list|trigger|cancel`, `repotracker config set --allow-remote-actions true|false`, Tauri commands (`worker_jobs.rs`), and an in-app 30s local agent loop emitting `remote_agent:job_started` / `remote_agent:job_finished`
- **Desktop UI Controls**: Enabled remote `Safe to fast-forward` checkboxes and batch queueing in **Pull Review** with live animated progress banners (`RemotePullJobsBanner`), **`Queue Safe Fast-Forward on <Machine>`** in remote Repo Drawers (`RemotePullQueueAction`), **Agent ready / read-only / offline** pills plus **Rescan Now** in **Machines**, and an **Allow remote actions** opt-in toggle in **Worker Settings**

### Changed
- Extracted `PairingCodesSection.tsx` and `MachineTokenSection.tsx` to keep every React component strictly under 300 lines
- Bumped workspace crates, Tauri app (`1.13.0` / `1.13.0.0`), Worker metadata (`1.13.0`), and MCP server version (`1.13.0`)

## [1.12.1.0] - 2026-12-18

### Added
- **Designated Handoff Folder (`tasks/handoffs`) & Auto-Create Save Action**: Upgraded the deterministic `AI handoff to resolve` template across Rust (`handoff_fs.rs`, `handoff.rs`), Worker/MCP (`worker/src/handoff.ts`), and Desktop (`src/lib/repo-handoff.ts`) with a **Handoff Tracking & Designated Folder** section instructing the AI to create the folder if missing, check `CLAUDE.md`/`AGENTS.md`, and write its reconciliation record to `<handoff_dir>/<date>-<slug>-resolution.md`
- **Configurable Folder & Path-Traversal Guard**: Added `AI handoff folder` input in `GeneralSettings` (`handoff_dir`), `handoff_dir` on `AppScannerConfig`, CLI `--handoff-dir` / `--write`, Worker `?handoff_dir=` / MCP `handoff_dir`, and strict relative-path sanitization blocking `..`, `.`, drive letters, control characters, and `.git`
- **One-Click Local Save Button**: Added **`Save to tasks/handoffs`** (uses the configured folder, creating it automatically if missing) in `PullHandoffBar` backed by `save_repo_handoff_file_cmd` and `useHandoffDir`

### Changed
- Bumped workspace crates, Tauri app (`1.12.1` / `1.12.1.0`), Worker metadata (`1.12.1`), and MCP server version (`1.12.1`)

## [1.12.0.0] - 2026-12-18

### Added
- **Deterministic "AI handoff to resolve" Clipboard Template**: Added zero-LLM, paste-ready Markdown resolution briefs generated directly from RepoTracker snapshot evidence (machine/OS access note, verdict-specific safe playbook, capped colliding/conflict/modified/untracked/incoming/plan/stash/worktree/branch lists honoring subject redaction, and hard read-only-first safety guardrails) across Rust (`crates/repotracker-core/src/handoff.rs`), CLI (`repotracker handoff --repo <PATH>`), Worker REST (`GET /v1/handoff`), MCP tool #20 (`generate_repo_handoff`), and Desktop frontend (`src/lib/repo-handoff.ts`)
- **One-Click Copy & Preview UI**: Added `PullHandoffBar` with the **`AI handoff to resolve`** clipboard button and inline **Preview** toggle inside `PullSafetyPanel` (local and remote machines) plus compact copy buttons on non-safe rows in `PullReviewRow`

### Changed
- Extracted `computeBackgroundActivityLabel` into `src/components/dashboard/ActivityBar.tsx` to keep `DashboardShell.tsx` strictly under 300 lines
- Bumped workspace crates, Tauri app (`1.12.0` / `1.12.0.0`), Worker metadata (`1.12.0`), and MCP server version (`1.12.0`) and updated `skills/review-pull-safety.md`

## [1.11.0.0] - 2026-12-18

### Added
- **Batch Pull Safety Review View**: Added dedicated **Pull Review** sidebar view (`PullReviewView`, `PullReviewRow`, `PullReviewBatchBar`, `src/types/pull-review.ts`) grouping behind repositories across all connected machines into **Safe to Fast-Forward**, **Needs Safety Stash**, **Blocked**, and **Diverged / Other Branch** with clickable KPI filter cards, machine filter, search, and **Fetch & Recheck All**
- **Local Batch Fast-Forward Engine & Live Progress**: Added `batch_safe_fast_forward_repos` and `process_single_batch_ff_repo` in `crates/repotracker-core/src/pull_actions.rs`, Tauri command `batch_safe_fast_forward_repos_cmd` emitting live `pull_safety:batch_progress` events, inline confirmation, animated progress bar, and `ActivityBar` status strictly refusing dirty, colliding, conflicted, diverged, or remote repositories
- **CLI `repotracker pull-safe`**: Added dry-run-by-default `repotracker pull-safe` (`--root`, `--fetch`, `--apply`, `--json`, `--safe-directory`) in `crates/repotracker-cli/src/pull_commands.rs` and updated `skills/review-pull-safety.md`

### Fixed
- **Pull Safety Header Wrapping**: Split `PullSafetyPanel` header into two unwrapped rows inside the 440px repo drawer so the verdict badge pill and **Fetch & Recheck** button never wrap awkwardly

### Changed
- Bumped workspace crates, Tauri app (`1.11.0` / `1.11.0.0`), Worker metadata (`1.11.0`), and MCP server version (`1.11.0`)

## [1.10.0.0] - 2026-12-18

### Added
- **Read-only Pull Safety Analyzer**: Added `analyze_pull_safety` and `review_repo_pull_safety` in `crates/repotracker-core/src/pull_safety.rs` classifying repositories into `up_to_date`, `safe_fast_forward`, `needs_stash_non_overlapping`, `blocked_collision`, `blocked_conflict`, `diverged_unpushed`, `not_on_default_branch`, `no_remote_target`, or `unknown` with full-set path collision detection, up to 10 incoming commits (respecting `redact_subjects`), and read-only in-memory `git merge-tree --write-tree --name-only -z` simulation
- **CLI & Schema Support**: Added optional `pull_safety` (`PullSafetyReport`) to `RepoState` and `schema/snapshot.schema.json` (preserving backwards compatibility with `1.9.0` snapshots) and added `repotracker review-pull` (`--repo`, `--root`, `--fetch`, `--json`, `--only-behind`, `--redact-subjects`, `--safe-directory`)
- **Worker & 19-Tool MCP Parity**: Added `GET /v1/pull-safety` and read-only MCP tool `review_pull_safety` (#19 at `/mcp`) in `worker/src/mcp_pull_safety.ts` with `summary_fallback` support for older clients plus `skills/review-pull-safety.md`
- **Desktop Drawer Pull Safety UI & Non-Destructive Local Pull Actions**: Added `PullSafetyPanel` and `PullSafetyFileList` inside `RepoDetailDrawer` with confirmation-guarded local actions (`safe_fast_forward_repo` strictly running `git merge --ff-only`, and `safe_stash_and_fast_forward_repo` creating a labeled `repotracker-pre-pull-<ts>` stash before fast-forwarding without auto-popping or dropping) plus live `ActivityBar` progress feedback

### Changed
- Updated `enrichLocalRepoRow` in `src/types/snapshot.ts` so live local snapshots refresh branch, sync status, ahead/behind counts, uncommitted state, and pull safety inside the dashboard without waiting for a full SQLite rescan
- Bumped workspace crates, Tauri app (`1.10.0` / `1.10.0.0`), Worker metadata (`1.10.0`), and MCP server version (`1.10.0`)

## [1.9.0.0] - 2026-12-18

### Added
- Dedicated **Machines** sidebar view (`MachinesView`, `MachineCard`) displaying all Worker-connected hosts with online/stale badges, OS, git/app versions, auth source (`d1`, `env_secret`, `both`), repo/dirty/error stats, View Repos jump, inline Rename, Revoke Tokens, and Remove Machine actions
- Self-service one-time machine pairing (`RT-XXXX-XXXX-XXXX`, 60-bit entropy, SHA-256 hashed in D1 `pairing_codes` and `machine_tokens` via `worker/migrations/0002_machine_enrollment.sql`) with atomic single-use redemption (`POST /v1/pairing-codes/redeem`) storing issued tokens directly into Windows Credential Manager or `~/.config/repotracker/token.env` (`0600`)
- `AddMachineModal` in the desktop UI, `PairMachineForm` reusable enrollment flow in `StepWorker` (**Pair with Code** / **Manual Token**) and **Settings -> Worker Sync**, and busy state reporting to `ActivityBar`
- Full CLI support (`repotracker pair <url> <code>` and `repotracker machines list|pair-code|revoke|remove`) powered by `repotracker_core::worker_admin` and 7 `worker_*` Tauri IPC handlers
- Full MCP parity (`18` total tools at `/mcp` and `skills/manage-machines.md`), adding `create_pairing_code`, `list_pairing_codes`, `revoke_pairing_code`, `update_machine`, `revoke_machine_tokens`, `remove_machine`, `get_attention_config`, and `update_attention_config` with shared REST/MCP validation and `DomainError` handling

### Changed
- Extended `authenticateMachine` in `worker/src/auth.ts` to check static `MACHINE_TOKENS_JSON` first and fall back to active D1 `machine_tokens` (`revoked_at IS NULL`) with `last_used_at` tracking and `listMachineAuthSummary`
- Updated `worker/test/d1-shim.ts` to execute all sorted `*.sql` migrations under `worker/migrations/` automatically and bumped Worker/MCP metadata to `1.9.0`

## [1.8.2.0] - 2026-12-18

### Added
- Configurable launch skip window (`skip_sync_hours` in General Settings, default `3` hours; `0` = always sync on launch) that opens straight into the dashboard from SQLite cache when recently synced while refreshing local snapshots in the background
- Per-repository freshness skip (`skipped` / `Done (recent)`) skipping unnecessary `git fetch` calls for already-fresh repositories on non-forced syncs (`Rescan` still forces a fresh `git fetch` across all repositories)
- Always-visible animated background activity bar (`ActivityBar`) beneath `DashboardHeader` whenever background local scans, remote refreshes, Radar updates, or app update checks/downloads are in progress
- Animated overall progress bar in `SyncScreen` (indeterminate during discovery, percentage fill + active counter while syncing) and `src/lib/sync-freshness.ts` unit tests

### Changed
- Removed the hardcoded 3-second sequential delay (`SYNC_DELAY`) in `scan_directories_sequential` and parallelized repository scans up to 8 concurrent tasks using `tokio::task::JoinSet` and `Semaphore` with `GIT_TERMINAL_PROMPT=0` and `GIT_OPTIONAL_LOCKS=0`
- Upgraded `DashboardHeader` local scan status to a spinning pill badge (`Refreshing local status...`) and tightened `SyncRepoRow` progress transitions (`duration-300`) with active pulse animations

## [1.8.1.0] - 2026-12-18

### Added
- `repotracker token hash` subcommand (`repotracker_core::token::{sha256_hex, resolve_worker_token_hash}`) computing lowercase SHA-256 digests of the configured bearer token without exposing raw secrets
- `scripts/rotate-token.ps1` zero-downtime token rotation script (dry run by default; `-Apply` performs overlap secret upload, machine store update, cutover, and auth verification)
- First-run wizard step `StepWorker` (`Worker Sync`) allowing new installs to configure and verify Worker connectivity live during onboarding or skip for local-only mode
- Retention batch chunking test/cutoff safety (`worker/src/retention.ts` chunks D1 deletes in 25-snapshot / 50-statement batches) and 3-step token rotation cutoff test in `worker/test/ingest.test.ts`

### Changed
- Expanded `WizardShell` from 4 to 5 steps and wired `refreshWorkerMeta()` on wizard completion in `src/App.tsx`
- Rewrote `README.md` to document two-machine architecture, Worker sync, CLI subcommands, MCP tools, token rotation, and signed Windows releases
- Bumped workspace, Tauri app, and Worker versions to `1.8.1` / `1.8.1.0`

### Fixed
- Removed `Icon?` from `.gitignore` (which matched `src-tauri/icons/` on case-insensitive Windows Git and caused `v1.8.0` CI release build `50330737811` to miss `icon.ico`)
- Completed `StepDone` `useEffect` dependency array (`excludedLocal`, `excludedGithub`)

## [1.8.0.0] - 2026-12-18

### Added
- Radar tab (`RadarView`) in the desktop app showing cross-machine Worker attention items grouped by machine with Machine, Kind, and Severity filters, stale machine indicators, offline SQLite cache, and click-to-open repository drawer navigation
- Cross-machine `All` comparison tab (`CompareView` and `buildCompareGroups`) displaying each `repo_key` once with machine rows and drift badges (`branch differs`, `commit differs`, `unpushed`, `dirty`, `stashes`, `missing on machine`)
- Repository history trend chart (`RepoHistoryChart`) inside `RepoDetailDrawer` backed by `worker_fetch_history` (`GET /v1/history`) across `Dirty`, `Worktrees`, `Stashes`, and `Behind origin` metrics
- Per-repository `redact_subjects` toggle and list management (`redacted_repos` in `AppScannerConfig`, `repotracker config add-redact-repo|remove-redact-repo`, Tauri `worker_toggle_repo_redaction`, `RedactedReposList`, and drawer toggle pill) with Rust + D1/MCP redaction tests
- Three read-only Claude workflow skills under `skills/`: `repo-radar`, `repo-cleanup-plan`, and `cross-machine-check`
- Signed Tauri v2 in-place updater (`useUpdater`, `UpdateSettings`, `tauri-plugin-updater` 2.14.1, `tauri-plugin-process` 2.4.0) with `Check for Updates`, `Update Now`, progress bar, release notes, and sidebar `Update` badge

### Changed
- Bumped Worker MCP server metadata to `1.8.0`, added `readOnlyHint: true` tool annotations (`ToolAnnotations`), and expanded tool descriptions with search keywords so hub `SEARCH_TOOLS` indexes all 10 tools
- Expanded `worker_client::fetch_attention` to page through all attention cursors automatically
- Extracted `DashboardSidebar` from `DashboardShell` and `remote-cache.ts` from `useMachineSnapshots` to keep React components under 300 lines
- Aligned `@tauri-apps/*` 2.13.x/2.14.1/2.9.0/2.7.0/2.6.0 versions across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json` (`1.8.0`), and updated `.github/workflows/release.yml` for Node 22, pnpm 10, NSIS bundles, and signed `latest.json` artifacts

### Fixed
- Added vertical scrolling (`h-full overflow-y-auto`) to `SettingsPanel` so settings sections are no longer clipped on smaller windows
- Fixed `extract_gh_username` parsing of `gh auth status` lines ending with `(keyring)` so GitHub status shows `wellforce-brandon` instead of `(keyring)`

## [1.7.0.0] - 2026-12-17

### Added
- Cloudflare Worker (`worker/`) deployed to the personal Cloudflare account (`repotracker`) with D1 schema (`worker/migrations/0001_initial.sql`), batched ingest (`POST /v1/snapshots/:snapshot_id/repos` and `/complete`), Read API (`/v1/machines`, `/v1/repos`, `/v1/attention`, `/v1/history`), and cron trigger (`*/30 * * * *`) for GitHub PR sync, 8 attention rules, and 14d/90d snapshot retention
- Read-only Streamable HTTP `/mcp` server inside the Worker serving 10 read-only tools (`list_machines`, `get_overview`, `list_attention`, `list_repos`, `get_repo`, `list_worktrees`, `list_stashes`, `compare_machines`, `list_prs`, `get_history`) with null coercion and cursor paging
- Rust Worker client (`repotracker_core::worker_client`), outbox flush, and bearer token resolution (`REPOTRACKER_TOKEN` env var on Linux, Windows Credential Manager via `repotracker token status|set|clear`), plus `repotracker scan --push` and `repotracker outbox flush`
- Tauri Worker backend commands (`worker_*`), SQLite `remote_cache` offline fallback with cached-age and stale-machine badges, and `WorkerSettings` UI in Settings
- Scheduled push templates in `scripts/install-windows-task.ps1` and `scripts/systemd/` (`repotracker-scan.service`, `repotracker-scan.timer`)

### Changed
- Extracted `DashboardHeader` from `DashboardShell` to keep React components under 300 lines and connect Worker-backed machine views
- Updated `worker/test/d1-shim.ts` to resolve migrations via `import.meta.url` so root `vitest` runs pass both frontend and Worker test suites
- Bumped workspace, desktop app, and Worker versions to `1.7.0` / `1.7.0.0`

## [1.6.0.0] - 2026-12-17

### Added
- Shared Rust scanner crate (`repotracker-core`) and `repotracker` CLI (`scan`, `outbox`, `config`, `schema`) for Windows and Linux
- Shared snapshot contract in `schema/snapshot.schema.json` with runtime TypeScript type guards
- Deep read-only repository probes for worktrees, stashes, branch drift (`for-each-ref` with `rev-list` fallback), dirty working tree breakdown, and loose plan files under `tasks/` and `plans/`
- Machine switcher in the desktop dashboard (`Colt-Shine` and `Pendragon (SSH)`) backed by live `ssh pendragon repotracker scan --json` pulls
- Repository detail drawer sections for worktrees, stashes, branches, working tree counts, and loose plan files, plus SSH host preference in Settings

### Changed
- Converted the repository root into a Cargo workspace unifying `repotracker-core`, `repotracker-cli`, and `src-tauri`
- Excluded `OneDrive`, `node_modules`, `target`, `.venv`, symlinks, and Windows junctions during repository discovery

## [1.5.1.0] - 2026-12-17

### Fixed
- Installed (release) builds no longer flash a console window for every git and gh command during scans and sync

## [1.5.0.0] - 2026-12-17

### Added
- Sync screen that checks repos one at a time with live per-repo status (waiting, fetching, checking, done, error)
- Setup wizard: expand each scan folder to include or exclude individual repos
- Setup wizard: pick which GitHub repos to track; repos already cloned locally are matched by remote URL (even if the folder was renamed) and shown with a "Local" badge
- Per-repo notes and categories (tags) in the repo detail drawer, with notes and tag columns in the dashboard table

### Changed
- Launch and Rescan now go through the sync screen instead of the old scan progress view
- Excluded repos are skipped on every scan

### Fixed
- Database reads returned rows in a shape Drizzle could not map, causing wrong or missing values
- Repos whose `git fetch` fails (offline, auth, no remote) now keep their local status instead of being dropped from the scan
- Repo detail drawer now reflects note and tag changes immediately
- Re-running the setup wizard with no exclusions now clears previously saved exclusions
- App no longer hangs on the loading screen when a scan throws

### Removed
- Old batch scanner and its progress screen

## [1.4.0.1] - 2026-03-25

### Fixed
- Duplicate scan_directory insert on re-running wizard (onConflictDoNothing)

### Changed
- Updated project docs, design guardrails, rules, and settings

## [1.4.0.0] - 2026-03-25

### Added
- Tauri 2.x desktop app scaffold with React 19 + Vite 6 + Tailwind v4
- SQLite database with Drizzle ORM schema (7 tables: repository, scan_result, user_meta, tag, repo_tag, scan_directory, app_config)
- Drizzle sqlite-proxy bridge to tauri-plugin-sql JavaScript API
- First-run setup wizard (4 steps: Welcome, Directories, GitHub, Done)
- Rust scanning commands: directory scanning, git status/fetch/ahead-behind detection
- GitHub CLI integration: auth status check, paginated repo fetching via `gh api`
- Repo matching logic: local + GitHub repos merged by normalized URL
- Dashboard with TanStack Table: sortable columns, global filter, repo detail drawer
- Settings panel: scan directory management, GitHub auth status, general preferences
- Scan progress screen with real-time event updates
- Status badges: synced, ahead, behind, diverged, local_only, remote_only
- Scan history management with configurable retention limit
- Rescan button with inline progress

### Fixed
- Async singleton race condition in database initialization (store promise, not value)
- useEffect infinite re-render loop in StepDirectories (ref-based fetch tracking)
- Repo upsert collision when matching by non-unique name (now matches by localPath/githubUrl)
- Silent data corruption from repoId fallback to 0 (now throws on failed lookup)
- Event listener race condition in useScan (await all listen() calls before scanning)
- setTimeout leak on component unmount in StepDone
- Blocking std::fs::exists() on Tokio runtime replaced with tokio::fs::try_exists()
- Settings saved on every keystroke changed to save-on-blur
- Git fetch batched in groups of 5 to prevent RAM spikes during scanning
- ScanProgress layout flicker from conditional rendering (fixed-height elements with opacity toggle)
- GitHub API timeout increased from 30s to 120s for large accounts
- Tauri SQL plugin permissions (added sql:allow-execute, sql:allow-select)
- App process cleanup on window close (std::process::exit on ExitRequested)

### Changed
- Variable shadow `scan` renamed to `latestScan` in useRepos
- Removed unused `loading` prop from DashboardShell
- `scan_single_local_repo` parameter changed from `&PathBuf` to `&Path`

## [1.3.0.1] - 2026-03-25

### Added
- RepoTracker project plan with 25 feature ideas, architecture, data model, and development phases
- First-run setup wizard design for user-agnostic, distributable app

### Changed
- Settings permissions to support local repo scanning and GitHub CLI auth

## [1.3.0.0] - 2026-03-24

### Added
- Add Practice skill wired to `wellforce-brandon/BP` via GitHub API
- Apply Practice skill wired to `wellforce-brandon/BP` via GitHub API
- Pre-plan hook to check LL-G and BP knowledge bases before creating plans
- Post-commit hook to evaluate if work should be contributed back to LL-G or BP
- Pre-commit changelog reminder hook with condensed update instructions

### Changed
- Commit-changelog rule set to `alwaysApply: true` so version bump instructions are always in context
- Pre-commit changelog enforcement hook status message clarified
