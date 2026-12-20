# Intent: Visual Plan Views for Understanding Progress Inside Plan Files

- **Status:** Approved
- **Originator:** Brandon
- **Captured:** 2026-12-19
- **Approved by:** Brandon

## Problem

RepoTracker can now open and display Markdown plan files for both local clones and remote machines inside `PlanViewerModal`, and it already parses phase/step structure (`Phase`, `Step`, `Stage`, `Milestone`, `Part`, `Wave`, `Sprint`) into a compact inspector tree (`PlanPhaseTree`). However, inside the modal itself, users can only read long plans as `Rendered` or `Raw` Markdown.

For multi-phase plans with dozens of checkboxes, nested sub-steps, and deferred sections, scanning raw Markdown top-to-bottom makes it hard to answer basic questions quickly: what is already completed, which phase is currently active, what remains in each stage, and what has repo-backed evidence of completion (such as commits, PRs, changelogs, or existing files).

## Proposed outcome

Add a **Visual** tab alongside `Rendered` and `Raw` inside `PlanViewerModal` that works identically for both local and remote plans, offering four complementary visual layouts driven by phase/step keywords and checklist items:

1. **Roadmap / Timeline:** A vertical connected stepper of phases and nested steps with status nodes, per-phase progress bars, expandable completed and remaining checklists, repo evidence badges, and a jump-to-Markdown link for each section.
2. **Pipeline / Flow Map:** Horizontal connected stage cards (for example Foundation, Core, Polish, Ship) with progress rings and nested step pills, plus a detail pane when clicking any stage.
3. **Status Board:** Four status columns (In Progress, Remaining, Completed, Deferred) with a toggle between Phase cards and Task cards so the user can scan by completion state instead of document order.
4. **Focus Dashboard:** An overview bar with overall completion ring and segmented phase progress, a highlighted Current Focus card for the active or next phase and its open items, and collapsible Completed and Deferred summaries.

## Affected users and systems

- **Users:** Brandon (and any RepoTracker desktop user) reviewing, auditing, or triaging multi-phase Markdown plans across local and remote machines.
- **Systems:** RepoTracker desktop frontend (`PlanViewerModal`, `MarkdownView`, `useConfig` for persisted viewer preferences, and a new client-side visual plan model merging `GroupedPlanItem.evaluatedPhases` with parsed Markdown blocks).

## Constraints

- Must live inside `PlanViewerModal` as a `Visual` tab alongside `Rendered` and `Raw`, and work seamlessly for both local plans and read-only remote plan copies.
- Must work for both structured plans (matching `Phase`, `Step`, `Stage`, `Milestone`, `Part`, `Wave`, `Sprint` headings) and plain Markdown plans (graceful fallback to top-level headings/checklists, plus an informative empty state if a file has no headings or tasks).
- Zero new npm or Rust dependencies (pure React + Tailwind v4 + Tabler Icons + existing `src/lib/markdown.ts`), preserving offline builds and bundle size.
- Must respect RepoTracker's v2 design guardrails: max 300 lines per React component file, named exports only, semantic CSS tokens supporting all 5 palettes (dark and light themes, WCAG AA contrast), `cn()` for merged classes, and Tabler icons only.
- Read-only visualization: viewing or switching layouts must never mutate plan files (especially remote copies).

## Out of scope

- Editing checkboxes, dragging Kanban cards to rewrite Markdown, or changing plan structure directly from the Visual tab (status writes remain explicit confirmed actions on local clones).
- Backend Rust parser rewrites or Cloudflare Worker schema changes (existing `evaluatedPhases` plus client-side Markdown enrichment provide all required data).
- Separate full-screen workspace route outside `PlanViewerModal` (can be added later if desired).
- Arbitrary Gantt dates or calendar scheduling (RepoTracker plans are phase-based, not timeline-date-based).

## Resolved Design Decisions

- **Default tab:** Default to `Rendered` Markdown, persisting the user's last selected tab (`Rendered`, `Visual`, or `Raw`) across sessions.
- **Status Board grouping:** Default to **By Phase** with switcher options for **By Step** (phases + nested sub-steps) and **By Task** (individual checklist items).
- **Completed tasks visibility:** Keep completed tasks visible by default with strikethrough, muted text, and a clear green check indicator (plus an optional `Open only` filter toggle when focusing strictly on remaining work).

## Lessons Learned / Gotchas

(Fill in during and after implementation. Route generalizable findings to LL-G via `/add-lesson`.)
