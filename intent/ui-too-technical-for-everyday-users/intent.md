# Intent: RepoTracker UI feels too technical for everyday users

- **Status:** Shipped
- **Originator:** Brandon
- **Captured:** 2026-12-21
- **Approved by:** Brandon

## Problem

RepoTracker has grown into a capable multi-computer dashboard for tracking code projects, updates, Markdown plans, and attention alerts, but its interface reads like an internal git power-user tool. Everyday users face unexplained developer jargon (`Pull Review`, `Dirty Tree`, `Safe to Fast-Forward`, `Needs Safety Stash`, `Radar`, `Taxonomy`, `Repo Prep`, `Superseded`, `Slice rail`, `active (checkboxes, 75%)`), dense filter rails shown all at once, and flat settings menus that mix basic preferences with developer infrastructure (`MCP Tokens`, `Worker & Privacy`, `SSH host alias`, and an internal `"Zero-scroll pane"` label).

Worse, buttons do not clearly explain what will happen before you click them, so non-technical users hesitate to click actions because they cannot tell whether a button is read-only, edits a file on disk, or triggers work on another computer.

## Proposed outcome

1. Opening RepoTracker greets the user with a plain-English "Today at a Glance" Home screen that explains what needs attention right now (safe updates ready to download, plans needing a check, attention items waiting, and connected computer health) with one-click navigation into each area.
2. Navigation tabs, status labels, filters, and Settings use clear, plain-English wording by default (for example, `Updates` instead of `Pull Review`, `Unsaved Edits` instead of `Dirty Tree`, `Safe to Update` instead of `Safe to Fast-Forward`, `Projects` instead of `Repos`, `Computers` instead of `Machines`), with technical git terms shown as secondary details.
3. Every workspace includes a short plain-English subtitle, an inline `?` help explanation, and clear action safety cues showing whether an action is read-only, edits local files, or runs on another computer.
4. Secondary filters, developer integrations, and advanced tools stay neatly tucked behind progressive disclosures ("More Filters", "Advanced & Developer Settings"), while a one-click **Everyday / Advanced** mode toggle lets power users reveal all technical metadata and tools anytime.
5. Zero existing functionality is removed: every workflow, filter, modal, remote action, plan viewer mode, and setting remains accessible.

## Affected users and systems

- **Users:** Brandon and any everyday or mixed-skill user running RepoTracker on desktop across one or more computers.
- **Systems:** RepoTracker desktop frontend (top navigation, Home overview, Projects, Updates, Plans, Attention, Computers, Settings, inspectors, and keyboard shortcuts guide). Backend sync, CLI, Cloudflare Worker, and MCP tooling remain unchanged.

## Constraints

- Zero lost functionality: every existing capability must remain reachable in Everyday Mode (via progressive disclosure) and directly visible in Advanced Mode.
- Must preserve full compatibility with existing local SQLite settings, Worker sync, CLI agents, and MCP tools.
- Must work cleanly in both light and dark themes at minimum supported window size (900x600) and larger desktop displays.
- Must keep all interactions keyboard-accessible.

## Out of scope

- Removing or deprecating any existing git, plan, overlap, taxonomy, repo prep, remote job, or MCP feature.
- Changing backend Tauri command contracts, Cloudflare Worker routes, CLI flags, or database schemas.
- Redesigning the first-run setup wizard (beyond aligning any overlapping terminology if helpful).

## Open questions

- Should `Attention` (formerly `Radar`) and `Computers` (formerly `Machines`) remain top-level tabs alongside `Home`, or stay accessible primarily from Home cards plus top-level tabs in Advanced Mode?
- Should existing users start in `Everyday` mode after updating (with a visible one-click switch to `Advanced` in the top bar), or choose their preferred mode on first launch after the upgrade?

## Lessons Learned / Gotchas

(Filled in after the work ships. Route anything generalizable to LL-G with `/add-lesson`.)
