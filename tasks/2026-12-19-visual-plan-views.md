---
status: done
created: 2026-12-19
---
# Plan: Visual Plan Views in PlanViewerModal

- **Upstream Intent:** [intent/visual-plan-views/intent.md](../intent/visual-plan-views/intent.md)
- **Target Scope:** Add a **Visual** tab alongside `Rendered` and `Raw` inside `PlanViewerModal` (working for both local and remote plan copies) with four visual layouts: **Roadmap / Timeline**, **Pipeline / Flow Map**, **Status Board**, and **Focus Dashboard**, driven by phase/step keywords (`Phase`, `Step`, `Stage`, `Milestone`, `Part`, `Wave`, `Sprint`) and Markdown checklists.

## Decisions & Architecture Summary

1. **Zero backend or Worker changes required:**
   - RepoTracker already computes `GroupedPlanItem.evaluatedPhases` (keyword detection, nesting via `parent_id`, deferred sections, per-item completion, and repo evidence like `from pr`, `from commit`, `from changelog`, `from branch`, and `likely_done_hint`).
   - `PlanViewerModal` already loads the full Markdown text for both local clones (`usePlanFileContent`) and remote copies (`useRemotePlanFetch`).
2. **Unified Client-Side Visual Model (`src/lib/plan-visual-model.ts`):**
   - Pure, unit-tested builder `buildVisualPlanModel(content: string, evaluatedPhases: WorkerEvaluatedPhase[]) -> VisualPlanModel`.
   - Parses the Markdown document into heading-delimited sections (via existing `src/lib/markdown.ts`), assigning deterministic heading anchor IDs (`slugifyHeadingId`) so any visual card can jump directly to its heading in `Rendered` view.
   - Merges `evaluatedPhases` metadata (repo evidence badges, `evidence_note`, `likely_done_hint`, deferred/ignored classification) onto matching Markdown sections by normalized heading/number/title.
   - Falls back seamlessly to Markdown-derived stages when `evaluatedPhases` is empty (for example freshly written docs, unparsed remote snapshots, or plain `##` sections with checkboxes), and extracts nested step bullets (such as `- [x] **Step 1.1 (...):**`) along with brief section notes and file-link counts.
3. **Four Visual Layouts under a single `Visual` tab (`PlanVisualView.tsx`):**
   - Top segmented toggle in `PlanViewerModal`: `Visual | Rendered | Raw`.
   - Sub-switcher inside `Visual`: `Timeline | Pipeline | Board | Focus`, plus a compact filter control (`All` vs `Open only` where applicable).
   - Persist preferred viewer mode (`plan_viewer_mode`, default `"rendered"`), visual layout (`plan_visual_layout`, default `"timeline"`), and board grouping (`plan_board_grouping`, default `"phase"`) in SQLite `app_config` (`src/hooks/useConfig.ts`) so the choice sticks across sessions.
4. **Design & KB Constraints Baked In:**
   - Zero new npm or Rust packages.
   - Keep every React component strictly under 300 lines, one component per file, named exports only, props interface `<ComponentName>Props`.
   - Use shadcn/RepoTracker v2 CSS tokens exclusively (`--panel`, `--well`, `--raised`, `--line`, `--text`, `--text-2`, `--text-3`, `--accent`, `--accent-ink`, `--success`, `--warning`, `--danger`) so all 5 palettes (dark + light) maintain WCAG AA contrast.
   - Use Tabler Icons (`@tabler/icons-react`) only, `cn()` for merged classes, and no spaces inside Tailwind arbitrary brackets.
   - Validate persisted config strings cleanly (no `as` casts on unknown values).

```mermaid
flowchart LR
    Local["usePlanFileContent (local .md)"] --> Modal["PlanViewerModal (Visual | Rendered | Raw)"]
    Remote["useRemotePlanFetch (remote copy .md)"] --> Modal
    Phases["group.evaluatedPhases (Rust/Worker evidence)"] --> Builder["buildVisualPlanModel()"]
    Modal --> Builder
    Builder --> Visual["PlanVisualView (layout switcher)"]
    Visual --> Timeline["PlanVisualTimeline (Roadmap / Stepper)"]
    Visual --> Pipeline["PlanVisualPipeline (Horizontal Flow Map)"]
    Visual --> Board["PlanVisualBoard (Status Kanban)"]
    Visual --> Focus["PlanVisualFocus (Overview + Spotlight)"]
    Visual -->|Jump to heading| MD["MarkdownView (scrollToHeadingId)"]
```

## Phases

### Phase 1: Foundation (Visual Plan Model & Markdown Heading Anchors)

- [x] **Step 1.1 (Deterministic heading anchors in `markdown.ts` and `MarkdownView.tsx`):**
  - **Files:** [src/lib/markdown.ts](file:///C:/Github/RepoTracker/src/lib/markdown.ts), [src/components/ui/MarkdownView.tsx](file:///C:/Github/RepoTracker/src/components/ui/MarkdownView.tsx)
  - Add `slugifyHeadingId(text: string, seen: Map<string, number>) -> string` and attach `anchorId: string` to `heading` blocks in `parseMarkdownBlocks`.
  - Render `id={block.anchorId}` on heading elements in `MarkdownView.tsx` and support an optional `highlightAnchorId?: string | null` prop that scrolls the heading into view smoothly (`scrollIntoView({ behavior: "smooth", block: "start" })`) and applies a brief accent highlight ring.
- [x] **Step 1.2 (Unified visual plan model builder):**
  - **File (new):** `src/lib/plan-visual-model.ts`
  - Define clean types:
    - `VisualPlanStatus`: `"complete" | "in_progress" | "incomplete" | "deferred" | "ignored"`
    - `VisualPlanTask`: `{ id, text, status, source, likelyDoneHint, parentPhaseId, parentPhaseTitle, anchorId }`
    - `VisualPlanStage`: `{ id, keyword, number, label, title, level, parentId, status, completeCount, inProgressCount, incompleteCount, countableCount, percentDone, evidenceSource, evidenceNote, summarySnippet, anchorId, tasks, children }`
    - `VisualPlanModel`: `{ stages, flatStages, allTasks, totalCountable, totalComplete, totalInProgress, totalIncomplete, overallPercent, currentFocusStage, completedStages, deferredStages, hasStructuredPhases, sourceMode: "evaluated" | "markdown_fallback" }`
  - Implement `buildVisualPlanModel(content, evaluatedPhases)`:
    - Matches `Phase`, `Step`, `Stage`, `Milestone`, `Part`, `Wave`, `Sprint` headings (mirroring `probe_plans_phases.rs` keyword rules) and maps Markdown heading blocks + child paragraphs/checklists to `anchorId`.
    - Reconciles `evaluatedPhases` (preserving repo evidence badges like `from pr`, `from commit`, `from changelog`, `likely_done_hint`, and `deferred` flags) with live Markdown tasks so completed items (`[x]`) and remaining items (`[ ]`, `[~]`) are both visible.
    - When a plan has no `Phase`/`Step` keywords, falls back to grouping by `##`/`###` headings with checklists (marking `sourceMode: "markdown_fallback"` so the UI can show a subtle "Grouped by headings" chip).
    - Computes `currentFocusStage`: first `in_progress` stage, else first `incomplete` non-deferred stage.
- [x] **Step 1.3 (Persist viewer preferences in `useConfig.ts`):**
  - **File:** [src/hooks/useConfig.ts](file:///C:/Github/RepoTracker/src/hooks/useConfig.ts)
  - Add `"plan_viewer_mode"` (`"visual" | "rendered" | "raw"`) and `"plan_visual_layout"` (`"timeline" | "pipeline" | "board" | "focus"`) to `ConfigKey` with runtime validators.

### Phase 2: Core (Four Visual Layouts & Modal Integration)

- [x] **Step 2.1 (Shared visual primitives & status helpers):**
  - **File (new):** `src/components/dashboard/plan-visual-helpers.tsx` (or `src/lib/plan-visual-styles.ts`)
  - Shared pure helpers for status icon, status badge classes (using semantic CSS vars), evidence pill (`from pr` / `from commit` / `from changelog` / `file exists`), and lightweight SVG progress ring (`PlanProgressRing.tsx`, < 60 lines).
- [x] **Step 2.2 (Layout 1: Roadmap / Timeline):**
  - **File (new):** `src/components/dashboard/PlanVisualTimeline.tsx` (< 250 lines)
  - Connected vertical timeline spine with status node icons (green check for complete, pulsing accent ring for in-progress, hollow circle for remaining, muted pause for deferred).
  - Collapsible stage cards showing title, keyword/number pill, `done/total` counter, progress bar, evidence badge, brief summary snippet, nested sub-stages, and task list.
  - Completed tasks remain visible by default with strikethrough, muted text, and a green completion check, plus an optional `Open only` filter toggle to hide completed items temporarily.
  - Each stage includes a subtle "View in Markdown" button that jumps to `anchorId` in `Rendered` view.
- [x] **Step 2.3 (Layout 2: Pipeline / Flow Map):**
  - **File (new):** `src/components/dashboard/PlanVisualPipeline.tsx` (< 250 lines)
  - Horizontal scrollable row of top-level stages connected by directional arrows, each displaying a progress ring, status pill, `done/total`, and compact nested step pills.
  - Clicking a stage card selects it (defaulting to `currentFocusStage`) and displays a focused detail panel underneath with its sub-steps, task checklist, summary notes, evidence tooltip, and "View in Markdown" link.
- [x] **Step 2.4 (Layout 3: Status Board):**
  - **File (new):** `src/components/dashboard/PlanVisualBoard.tsx` (< 250 lines)
  - 4-column board: **In Progress**, **Remaining**, **Completed**, and **Deferred** (responsive 2x2 grid on narrower modal widths, 4 columns on wide desktop).
  - Compact header toggle: **By Phase** (default), **By Step** (includes nested sub-steps), and **By Task** (distributes individual checklist items across columns tagged with their parent phase badge).
  - Clicking any card's anchor button jumps straight to that section in `Rendered` view.
- [x] **Step 2.5 (Layout 4: Focus Dashboard):**
  - **File (new):** `src/components/dashboard/PlanVisualFocus.tsx` (< 250 lines)
  - Top hero bar: overall SVG completion ring, `X / Y tasks complete`, and a segmented phase progress strip where each segment corresponds to a top-level stage (colored by status, clickable to focus).
  - Highlighted **Current Focus** card for `currentFocusStage` showing all open and in-progress items, `file exists (likely)` hints, and section summary notes.
  - Two collapsible summary sections underneath: **Completed Phases** (compact green chips + evidence badges) and **Up Next / Deferred** (compact counts).
- [x] **Step 2.6 (Visual container & `PlanViewerModal` integration):**
  - **File (new):** `src/components/dashboard/PlanVisualView.tsx` (< 180 lines)
  - **File (edit):** [src/components/dashboard/PlanViewerModal.tsx](file:///C:/Github/RepoTracker/src/components/dashboard/PlanViewerModal.tsx)
  - Add `Visual` to the `PlanViewerModal` top toggle (`Visual | Rendered | Raw`), loading/saving `plan_viewer_mode` and `plan_visual_layout`.
  - Pass `content`, `evaluatedPhases`, and `onJumpToHeading(anchorId)` into `PlanVisualView`.
  - When `onJumpToHeading` fires, switch `viewMode` to `"rendered"` and pass `highlightAnchorId` to `MarkdownView`.
  - Keep `PlanViewerModal.tsx` strictly under 300 lines (extract toolbar into `PlanViewerToolbar.tsx` if needed).

### Phase 3: Polish (Keyboard Shortcuts, Empty States, and Palette Contrast)

- [x] **Step 3.1 (Empty & prose-only plan handling):**
  - If a Markdown document has neither phases nor checklist items (pure narrative/reference doc), show a clean empty state in `Visual` with heading outline links and a one-click **Switch to Rendered** button instead of blank columns.
  - When a plan has headings without `Phase`/`Step` keywords (`sourceMode === "markdown_fallback"`), show a subtle info pill (`"Grouped by Markdown headings"`).
- [x] **Step 3.2 (Keyboard navigation & accessibility):**
  - Support `Left`/`Right` arrow keys on the layout switcher (`role="tablist"`, `aria-selected`) and stage cards in Pipeline mode, with visible focus rings across all 5 palettes.
  - Verify contrast and visual clarity in both dark (`nightfall`, `graphite`, `solarized-dark`) and light (`daylight`, `solarized-light`) themes.
- [x] **Step 3.3 (Optional inspector entry point):**
  - Add a subtle shortcut or hint when opening a plan with parsed phases so users can jump straight into `Visual` view.

### Phase 4: Ship (Tests, Static Gates, and Release)

- [x] **Step 4.1 (Unit & component tests):**
  - `src/lib/plan-visual-model.test.ts`:
    - Parses `Phase` / `Step` / `Stage` / `Milestone` / `Wave` / `Sprint` headings + dotted sub-steps (`1.1`, `2a`).
    - Merges `evaluatedPhases` repo evidence (`from pr`, `from commit`, `likely_done_hint`) onto live Markdown sections.
    - Falls back cleanly to plain `##` headings with checkboxes when `evaluatedPhases` is empty.
    - Handles deferred sections, empty/prose-only docs, duplicate heading anchors, and truncated remote previews without crashing.
  - `src/components/dashboard/PlanVisualView.test.tsx`:
    - `renderToStaticMarkup` coverage for all 4 layouts (`Timeline`, `Pipeline`, `Board` by Phase and by Task, `Focus`), prose-only empty state, and `PlanViewerModal` rendering `Visual` tab for both local and remote read-only copies.
  - Update `src/lib/markdown.test.ts` for deterministic heading `anchorId` generation.
- [x] **Step 4.2 (Quality gates & release):**
  - Run `pnpm vitest run`, `pnpm tsc --noEmit`, `pnpm biome check` on all touched files, and `pnpm build` (verify Vite bundle succeeds cleanly).
  - Verify all new/modified React components are under 300 lines and TS modules under 500 lines.
  - Pause and ask Brandon before `CHANGELOG.md` release bump, `git commit`, and `git push`.

## Error Handling & Edge Cases

| Edge Case | Handling |
|---|---|
| Plan has no `Phase`/`Step` keywords (just `##` headings and checkboxes) | Automatically falls back to heading-grouped stages with a subtle `"Grouped by headings"` badge. |
| Plan is pure prose with zero headings or checkboxes | Shows a clean empty state in `Visual` with a one-click **Open Rendered Markdown** button. |
| Duplicate heading titles (e.g., two `### Tasks` sections) | `slugifyHeadingId` appends `-2`, `-3`, etc. so every anchor ID is unique and jumps to the exact occurrence. |
| Remote plan copy truncated at 256 KB | Visual model parses all available content safely and keeps the existing truncation banner visible above the Visual view. |
| Plan has 20+ phases or 200+ tasks | Timeline collapses completed phases by default; Board caps visible items per column with a "Show all" expansion; Pipeline scrolls horizontally cleanly without overflowing the modal. |
| User switches between plans while `Visual` is open | Selected Pipeline stage resets to the new plan's `currentFocusStage`; jump highlight clears cleanly. |

## Rollback Plan

- Pure frontend addition with zero database migrations, zero Rust changes, and zero Worker changes.
- Rolling back is a clean git revert of the frontend components and `plan-visual-model.ts`; existing `Rendered` and `Raw` modes remain completely untouched.

## Lessons Learned / Gotchas

- **Biome a11y rules prefer native semantics over ARIA roles on `<div>`:** Using `role="progressbar"` with `aria-valuenow`/`aria-valuemin`/`aria-valuemax` on progress rings and `<fieldset>` instead of `<div role="group">` satisfies Biome's `useAriaPropsSupportedByRole` and `useSemanticElements` checks cleanly without suppressions.
- **Reconciling `evaluatedPhases` with live Markdown sections:** `PlanPhaseTree` only renders open items from `evaluatedPhases`; merging `evaluatedPhases` repo evidence (`from pr`, `from commit`, `likely_done_hint`) onto live Markdown blocks keeps completed `[x]` items visible with strikethrough while preserving exact heading anchor IDs for jump-to-Markdown.
