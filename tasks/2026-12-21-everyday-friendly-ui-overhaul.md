---
status: done
created: 2026-12-21
---
# Plan: Everyday-Friendly UI Overhaul (Plain English, Home Overview, Progressive Disclosure, Everyday/Advanced Mode)

- **Upstream Intent:** [intent/ui-too-technical-for-everyday-users/intent.md](../intent/ui-too-technical-for-everyday-users/intent.md)
- **Target Scope:** Redesign RepoTracker's desktop frontend so it feels immediately obvious and approachable for everyday users while keeping **100% of existing functionality intact** and one click away via progressive disclosure and an **Everyday / Advanced** mode switch.

## Confirmed Direction & Non-Negotiables

1. **Zero lost functionality:** Every single existing screen, action, modal, filter, remote job, plan view, cleanup flow, setting, and keyboard shortcut remains working and reachable.
2. **Plain English first, git terms as secondary details:** Rename UI-facing labels cleanly through a central copy dictionary (`src/lib/ui-copy.ts`), while keeping internal Tauri commands, Worker routes, DB columns, and MCP tool names untouched for 100% backwards compatibility.
3. **Four core UX upgrades:**
   - **Home ("Today at a Glance") landing screen** summarizing safe updates, plans needing a check, attention items, and connected computers, with one-click deep links into each workspace.
   - **Everyday vs Advanced mode toggle** persisted in local SQLite `app_config` (`ui_experience_mode`: `"everyday"` | `"advanced"`), accessible from the top bar and Settings -> Appearance.
   - **Progressive disclosure + plain-English guided headers** on every workspace (collapsible "More Filters", grouped Everyday vs Advanced Settings, removal of dev-only copy like `"Zero-scroll pane"`).
   - **Inline `?` help popovers + Action Safety Cues** (`Read-only`, `Safe · Downloads updates only`, `Edits local file on disk`, `Runs on <computer>`) so users always know the impact of any button before clicking.
4. **Architecture & KB Guardrails:**
   - Frontend-only change (zero Rust crate additions, zero Worker deploys, zero D1 migrations).
   - React component files strictly under 300 lines, named exports only, `<ComponentName>Props` interfaces, Tabler Icons only, `cn()` for merged Tailwind classes (no spaces inside arbitrary brackets).
   - Never pass freshly minted `data ?? []` arrays directly into TanStack Table (`useReactTable`) on every render (LL-G React HIGH); keep module-level empty constants or memoized references.
   - Never rely on background color alone for active/safety states; include explicit borders, icons, and text labels (LL-G Accessibility HIGH).
   - Verify both light and dark themes across all views at 900x600 and standard desktop widths.

## Zero-Functionality-Loss Parity Matrix

Every existing capability is mapped below to confirm nothing is dropped:

| Existing Feature / Area | Everyday Mode Location & Label | Advanced Mode Visibility |
|---|---|---|
| `Repos` workspace + search + table + inspector | **Projects** tab (plain-English status badges & filter chips: All, Updates Ready, Unsaved Edits, Pinned, Has Plans) | Same tab + raw branch/ahead/behind/dirty counts inline + Git Objects sub-tab surfaced directly |
| `Compare Diffs` across machines | Accessible via Projects sidebar (**Compare Computers**) when 2+ computers exist | Prominently shown in Projects sidebar + header quick button |
| `Pull Review` (buckets, batch pull, remote pull jobs, handoff) | **Updates** tab (`Safe to Update`, `Save Local Edits First`, `Has Conflicts`, `Different Branch`) with plain-English safety cues | Same tab + raw verdicts (`safe_fast_forward`, `needs_stash`, `blocked`), overlapping file details, and git ref specs |
| `Plans` (All, Triage, Open Only, Needs Review, Overlaps, Closed, Visual Views, Remote Fetch/Save, Archive/Delete) | **Plans** tab with primary views (`Active`, `Needs Check`, `Completed`) and **More Filters** drawer exposing `Triage`, `Overlaps`, `Machine`, `Commit state`, `Include reference`, `Topics` | All 6 views, all filters, `Taxonomy`, `Repo Prep`, and parser confidence (`checkboxes, 75%`) shown directly |
| `Taxonomy` & `Repo Prep` | Available under **More Tools** menu in Plans header | Direct buttons in Plans header (current behavior) |
| `PlanViewerModal` (Rendered, Visual Timeline/Pipeline/Board/Focus, Raw, Open in App, T3 Code, Save Locally) | All modes preserved; `Raw` and `Review in T3 Code` clearly labeled with safety/scope hints | Identical, full paths & raw frontmatter details visible |
| `Radar` (attention items, snooze/unsnooze, changes banner) | **Attention** tab (plus top-level summary card on **Home**) with plain-English kind labels (e.g., `Unpushed Edits`, `Old Saved Work`, `Waiting Pull Request`) | Same tab + raw severity/kind badges and full age telemetry |
| `Machines` (list, pairing codes, revoke, remove, remote actions, self-update) | **Computers** tab (plus Connected Computers strip on **Home**) with plain-English status (`Online`, `Idle`, `Needs Update`) | Same tab + machine IDs, pairing code manager, token revocation, and agent diagnostics |
| `Settings` (all 9 sections) | Grouped into **Everyday Settings** (`Appearance & Mode`, `Project Folders`, `Saved Files`, `Computers & Sync`, `App Updates`) + collapsible **Advanced & Developer** (`Cloud Sync / Worker`, `Auto-Fetch Rules`, `AI Launcher`, `MCP Tokens`, `GitHub Connection`, `SSH Fallback`) | All 9 sections expanded in left rail; `"Zero-scroll pane"` badge removed everywhere |
| Keyboard shortcuts (`1` to `6`, `,`, `[`, `P`, `/`, arrows, `?`) | All shortcuts preserved and updated in `ShortcutsModal` with plain-English workspace names | Identical |

## Plain-English Naming Map (`src/lib/ui-copy.ts`)

| Internal / Current Term | Everyday Mode Label | Secondary / Advanced Detail |
|---|---|---|
| `Repos` | `Projects` | `Repos (Git)` |
| `Pull Review` | `Updates` | `Pull Review (Safe Fast-Forward)` |
| `Plans` | `Plans` | `Plans (Markdown Tasks)` |
| `Radar` | `Attention` | `Radar (Cross-Machine Alerts)` |
| `Machines` | `Computers` | `Machines (Paired Agents)` |
| `Dirty Tree` | `Unsaved Edits` | `Dirty working tree` |
| `Needs Pull` / `N behind` | `Updates Ready` / `N updates ready` | `N commits behind upstream` |
| `N ahead` | `N not backed up` | `N commits ahead of upstream` |
| `Diverged` | `Needs Merge` | `Diverged from upstream` |
| `Safe to Fast-Forward` (`Safe FF`) | `Safe to Update` | `safe_fast_forward (ff-only)` |
| `Needs Safety Stash` | `Save Local Edits First` | `needs_stash` |
| `Blocked (Collision / Conflict)` | `Has Conflicts` | `blocked (merge conflict)` |
| `Diverged / Other Branch` | `Different Branch or Out of Sync` | `diverged_or_branch` |
| `active (checkboxes, 75%)` | `Active (auto-detected)` | `active (checkboxes, 75%)` |
| `Superseded` | `Replaced` | `Superseded` |
| `Park` | `Pause` | `Park` |
| `Slice rail` | `Sidebar` | `Contextual slice rail` |
| `Panel` | `Details` | `Inspector panel` |

## Phases

### Phase 1: Foundation (Experience Mode Context, Central Copy Dictionary, Shared UX Primitives)

- [x] **Step 1.1 (Experience Mode hook & context):**
  - **File (new):** `src/hooks/useExperienceMode.tsx`
  - React context `ExperienceModeProvider` + `useExperienceMode()` hook storing `mode: "everyday" | "advanced"` (default `"everyday"`), persisted in SQLite `app_config` under key `ui_experience_mode` via existing `getConfig` / `setConfig` from [useConfig.ts](file:///C:/Github/RepoTracker/src/hooks/useConfig.ts).
  - Also store optional `default_start_view` (`"home"` | `"dashboard"` | `"plans"`) so users who prefer opening directly to Projects or Plans can set that in Settings.
  - Wrap `DashboardShell` (or root app in `src/App.tsx`) with `ExperienceModeProvider`.
- [x] **Step 1.2 (Central plain-English copy & label helper):**
  - **File (new):** `src/lib/ui-copy.ts`
  - Pure, unit-tested helpers keyed by `ExperienceMode` (`"everyday"` | `"advanced"`):
    - Workspace titles, short tab labels, one-sentence subtitles, and `?` help content (`WORKSPACE_COPY`).
    - Sync status labels + plain-English descriptions (`getSyncStatusCopy(status, ahead, behind, mode)`).
    - Pull safety bucket labels + plain-English explanations (`getPullBucketCopy(bucket, mode)`).
    - Attention / Radar kind labels + plain-English explanations (`getAttentionKindCopy(kind, mode)`).
    - Plan status & source labels (`getPlanStatusCopy(status, source, confidence, mode)`).
- [x] **Step 1.3 (Reusable guided UX primitives):**
  - **Files (new):**
    - `src/components/ui/HelpPopover.tsx`: Accessible `?` icon button + dismissible inline/popover explanation box (`aria-expanded`, `aria-controls`, closes on Escape or outside click, respects both light and dark themes).
    - `src/components/ui/ActionSafetyBanner.tsx`: Consistent safety cue strip (`"readonly"` | `"safe_pull"` | `"edits_local"` | `"runs_remote"`) with Tabler icon, short badge, and one-line plain-English preview of what clicking the buttons below will do.
    - `src/components/ui/ViewIntroHeader.tsx`: Compact guided workspace header combining title, `?` `HelpPopover`, one-line plain-English subtitle, and right-aligned action slots without adding vertical bloat at 900x600.

### Phase 2: Core (Home Overview, Topbar & Navigation, Everyday/Advanced Mode Wiring)

- [x] **Step 2.1 (New `HomeView` "Today at a Glance" workspace):**
  - **Files (new):** `src/components/dashboard/HomeView.tsx`, `src/components/dashboard/HomeSummaryCard.tsx`
  - Shows a calm, immediately understandable overview using data already loaded in `DashboardShell`:
    1. **Project Updates card:** Counts safe-to-update vs needs-attention updates across computers; primary button **"Review Updates"** jumps straight to `Updates` (and offers a clear "All projects are up to date" green state when 0).
    2. **Project Plans card:** Counts active plans and plans needing a check; button **"Open Plans"** jumps to `Plans` (pre-filtered or default).
    3. **Needs Attention card:** Summarizes active attention items (unpushed work, waiting PRs, stale computers); button **"Review Attention"** jumps to `Attention` (or offers a one-line explanation + Setup button if multi-computer sync is not configured yet).
    4. **Connected Computers strip:** Shows This PC + paired computers with online/stale dots, project counts, last scan time, and **"Check for Updates"** / **"Manage Computers"** actions.
    5. **Collapsible "How RepoTracker works" card** (expanded on first visit or via `?`, dismissible and saved in `app_config` as `home_guide_dismissed`) explaining the read-only scanning model in 3 plain sentences.
- [x] **Step 2.2 (Topbar, keyboard shortcuts, and view routing):**
  - **Files:** [src/components/dashboard/WorkspaceTopbar.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/WorkspaceTopbar.tsx), [src/components/dashboard/DashboardShell.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/DashboardShell.tsx), [src/components/dashboard/DashboardMainContent.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/DashboardMainContent.tsx), [src/components/ui/ShortcutsModal.tsx](file:///C:/Github/RepoTracker/src/components/ui/ShortcutsModal.tsx)
  - Add `"home"` to `DashboardView` (default initial view unless user sets `default_start_view`).
  - Update topbar tab order & labels via `WORKSPACE_COPY[mode]`:
    - `Home`, `Updates`, `Plans`, `Projects`, `Attention`, `Computers` (or keep `Attention` and `Computers` visible as clean tabs so zero navigation depth is lost while Home surfaces them as big friendly cards!).
  - Add compact **Everyday / Advanced** mode pill button in the topbar right cluster with tooltip explaining what changes.
  - Rename internal-feeling tooltips (`"Toggle slice rail ([)"` -> `"Show or hide sidebar ([)"`, `"Panel"` -> `"Details"`).
  - Update numeric shortcuts (`1` Home, `2` Projects, `3` Updates, `4` Plans, `5` Attention, `6` Computers, `,` Settings) and sync `ShortcutsModal` descriptions dynamically with `mode`.

### Phase 3: Polish (Guided Headers, Progressive Disclosure, Safety Cues Across All 6 Workspaces)

- [x] **Step 3.1 (Updates view, formerly Pull Review):**
  - **Files:** [src/components/dashboard/PullReviewView.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PullReviewView.tsx), [src/components/dashboard/PullReviewSliceRail.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PullReviewSliceRail.tsx), [src/components/dashboard/PullReviewInspector.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PullReviewInspector.tsx), [src/components/dashboard/PullSafetyPanel.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PullSafetyPanel.tsx), [src/types/pull-review.ts](file:///C:/Github/RepoTracker/src/types/pull-review.ts)
  - Add `ViewIntroHeader` with plain-English explanation of safe updates vs local edits vs conflicts.
  - Render plain-English bucket labels in Everyday Mode (`Safe to Update`, `Save Local Edits First`, `Has Conflicts`, `Different Branch`) and show raw git verdicts (`safe_fast_forward`, `needs_stash`, etc.) in Advanced Mode or expandable technical details.
  - Add `ActionSafetyBanner` above single and batch pull actions explaining clearly whether local edits are untouched, stashed safely, or queued on a remote computer.
- [x] **Step 3.2 (Plans view & Inspectors):**
  - **Files:** [src/components/dashboard/PlansView.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlansView.tsx), [src/components/dashboard/PlansSliceRail.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlansSliceRail.tsx), [src/components/dashboard/PlanInspector.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanInspector.tsx), [src/components/dashboard/PlanReviewActionBar.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanReviewActionBar.tsx), [src/components/dashboard/RemotePlanActionBar.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/RemotePlanActionBar.tsx), [src/components/dashboard/PlanViewerModal.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanViewerModal.tsx)
  - Add `ViewIntroHeader` with `?` popover explaining local vs remote plans and how status updates work.
  - Progressive disclosure in `PlansSliceRail.tsx`:
    - Everyday Mode shows primary views (`Active`, `Needs Check`, `Completed`) cleanly at top, and tucks `Triage`, `Overlaps`, `Commit state`, `Include reference`, and `Topics` inside an expandable **"More Filters"** section (auto-expanded when any advanced filter is active so state is never hidden!).
    - Advanced Mode shows all views and filters directly (preserving current layout).
  - Progressive disclosure in Plans header:
    - In Everyday Mode, group `Taxonomy` and `Repo Prep` inside a clean **"More Tools"** dropdown with one-line descriptions of what each tool does; in Advanced Mode, keep them as direct header buttons.
  - In `PlanInspector` and `PlanReviewActionBar` / `RemotePlanActionBar`:
    - Translate `active (checkboxes, 75%)` to `"Active · auto-detected from checklist"` in Everyday Mode (with exact parser detail in tooltip / Advanced Mode).
    - Add `ActionSafetyBanner` distinguishing **Read-only copy** (remote plans) vs **Edits local Markdown file** (`Mark Done`, `Pause`, `Replaced`, `Write Tags`, `Archive / Delete`).
- [x] **Step 3.3 (Projects view, formerly Repos):**
  - **Files:** [src/components/dashboard/ReposWorkspace.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/ReposWorkspace.tsx), [src/components/dashboard/ReposSliceRail.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/ReposSliceRail.tsx), [src/components/dashboard/StatusBadge.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/StatusBadge.tsx), [src/components/dashboard/RepoInspector.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/RepoInspector.tsx), [src/components/dashboard/RepoInspectorTabs.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/RepoInspectorTabs.tsx)
  - Add `ViewIntroHeader` with `?` help explaining what the status badges mean.
  - Update `ReposSliceRail` filter labels (`Everything` -> `All Projects`, `Needs Pull` -> `Updates Ready`, `Dirty Tree` -> `Unsaved Edits`, `Compare Diffs` -> `Compare Computers`).
  - Update `StatusBadge` to use `getSyncStatusCopy(..., mode)` with plain-English tooltips even in Advanced Mode.
  - In `RepoInspectorTabs`, label tabs clearly (`Overview`, `Updates`, `Git Details`, `Notes`), with a brief plain-English note inside `Git Details` explaining Worktrees, Stashes, and Branches when opened in Everyday Mode.
- [x] **Step 3.4 (Attention / Radar & Computers / Machines views):**
  - **Files:** [src/components/dashboard/RadarView.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/RadarView.tsx), [src/components/dashboard/RadarSliceRail.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/RadarSliceRail.tsx), [src/components/dashboard/RadarItemRow.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/RadarItemRow.tsx), [src/components/dashboard/MachinesView.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/MachinesView.tsx), [src/components/dashboard/MachineInspector.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/MachineInspector.tsx)
  - Add `ViewIntroHeader` + `?` help to both views.
  - Translate `RADAR_KIND_LABELS` in Everyday Mode (`Unpushed` -> `Not Backed Up`, `Dirty default` -> `Unsaved Edits on Main`, `Old stash` -> `Old Saved Edits`, `Idle worktree` -> `Unused Extra Folder`, `PR waiting` -> `Pull Request Waiting`, `Stale machine` -> `Computer Not Seen Recently`).
  - Add `ActionSafetyBanner` in `MachineInspector` before remote actions (`Remote Rescan`, `Pull Safe Updates`, `Update App`, `Revoke Tokens`, `Remove Computer`).
- [x] **Step 3.5 (Settings reorganization & cleanup):**
  - **Files:** [src/components/settings/SettingsPanel.tsx](file:///C:/Github/RepoTracker/src/components/settings/SettingsPanel.tsx), [src/components/settings/AppearanceSettings.tsx](file:///C:/Github/RepoTracker/src/components/settings/AppearanceSettings.tsx), [src/components/settings/GeneralSettings.tsx](file:///C:/Github/RepoTracker/src/components/settings/GeneralSettings.tsx)
  - Remove the internal `"Zero-scroll pane"` badge from `SettingsPanel.tsx`.
  - Group the Settings left rail into two clear sections:
    - **Everyday Settings:** `Appearance & Mode`, `Project Folders`, `General & Saved Files`, `GitHub Account`, `App Updates`
    - **Advanced & Developer** (collapsed behind a clean toggle in Everyday Mode, expanded in Advanced Mode): `Multi-Computer Sync (Worker)`, `Auto-Fetch Policy`, `AI Launcher & Handoff`, `MCP Tokens`
  - Add an **Experience Mode (Everyday vs Advanced)** selector and **Startup Screen (`Home` vs `Projects` vs `Plans`)** selector in `AppearanceSettings.tsx`.
  - Tuck `Remote SSH host alias` and `AI handoff folder` in `GeneralSettings.tsx` into a collapsible **"Advanced options"** disclosure in Everyday Mode.

### Phase 4: Ship (Tests, Theme/Layout Audit, and Release)

- [x] **Step 4.1 (Unit & component tests):**
  - `src/lib/ui-copy.test.ts`: Verify every status, bucket, attention kind, and workspace has non-empty Everyday and Advanced labels, subtitles, and help text.
  - `src/hooks/useExperienceMode.test.tsx`: Verify default mode (`"everyday"`), toggle persistence via `setConfig`, and hydration via `getConfig`.
  - `src/components/dashboard/HomeView.test.tsx`: Verify all 3 summary cards, Connected Computers strip, deep-link callbacks, and collapsible guide.
  - Update any existing component tests asserting old button/tab labels (e.g., `RemotePlanActionBar.test.tsx`, `PlanVisualView.test.tsx`).
- [x] **Step 4.2 (Quality gates & visual verification):**
  - Run `pnpm vitest run`, `pnpm tsc --noEmit`, and `pnpm biome check .`
  - Verify both Light and Dark themes at 900x600 and 1280x800 across `Home`, `Updates`, `Plans`, `Projects`, `Attention`, `Computers`, and `Settings` in both Everyday and Advanced modes.
  - Confirm every row in the Zero-Functionality-Loss Parity Matrix works end to end.
- [x] **Step 4.3 (Commit & release, pause for confirmation):**
  - Ask Brandon before updating `CHANGELOG.md`, committing, pushing, or tagging a release.

## Error Handling & Edge Cases

| Edge Case | Handling |
|---|---|
| User upgrades from an older version with active filters or bookmarks | `ui_experience_mode` defaults safely to `"everyday"` if missing from `app_config`; if any advanced filter (e.g., `Overlaps` or `Commit state`) is non-default, automatically expand **"More Filters"** so active filters are never silently hiding rows. |
| Single-computer user (no Worker configured) | Home screen hides multi-computer sync noise and shows a clean 1-computer status strip + an optional secondary link to connect another computer later. |
| Narrow desktop window (900x600) | Topbar tabs and `ViewIntroHeader` wrap/truncate cleanly with `min-w-0` and `shrink-0`; `?` popovers never overflow viewport edges. |
| Keyboard-only navigation & screen readers | All `?` help buttons use `aria-expanded` / `aria-controls` and dismiss on `Escape`; safety badges pair icons + text + borders (never color alone). |

## Rollback Plan

- Purely additive/presentational frontend refactor with zero backend, Worker, CLI, or database schema changes.
- Rolling back is a clean git revert; any `ui_experience_mode` or `home_guide_dismissed` keys stored in `app_config` are ignored harmlessly by earlier builds.

## Lessons Learned / Gotchas

(Fill in during and after implementation. Route generalizable findings to LL-G via `/add-lesson` and project-specific ones to `.claude/agent-memory/debugging.md`.)

- [x] Check whether any existing E2E or unit tests query tabs/buttons by exact legacy strings (`"Pull Review"`, `"Dirty Tree"`, `"Radar"`) and update them alongside `ui-copy.ts`. (`RemotePlanActionBar.test.tsx` asserted `"Superseded"` / `"Park"`; updated to cover both Everyday Mode `"Replaced"` / `"Pause"` and Advanced Mode `"Superseded"` / `"Park"`.)
- [x] Verify that keeping `Attention` and `Computers` in the topbar alongside `Home` fits cleanly at 900px width without triggering horizontal scrollbar clipping. (Compact `px-2`, `text-[12.5px]` tab sizing + compact Everyday/Advanced pill keeps all 6 tabs visible at 900px.)
- [x] Verify `HomeView` derived counts reuse memoized selectors in `DashboardShell` so switching tabs or toggling Everyday/Advanced mode never causes redundant recomputation.
- [x] Biome `lint/a11y/useSemanticElements` flags `<div role="region">` in favor of semantic `<section aria-label={...}>` for accessible popovers (`HelpPopover.tsx`).
