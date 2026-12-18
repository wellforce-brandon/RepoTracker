---
name: repo-radar
description: Answer "what fell off my radar" across Colt-Shine, Pendragon, and any tracked machine using read-only RepoTracker MCP tools.
user-invocable: true
argument-hint: [optional: machine slug such as colt-shine or pendragon]
---

# Repo Radar

Summarize what needs attention across Brandon's repositories on every machine using only read-only RepoTracker MCP tools.

## Tool Calling Rules

- Always check whether the RepoTracker tools are exposed directly (`list_machines`, `get_overview`, `list_attention`) or through the Wellforce MCP Hub (`SEARCH_TOOLS` / `GET_TOOL_SCHEMAS` / `MULTI_EXECUTE_TOOL` on `custom:repotracker`).
- Never modify repositories, delete branches or worktrees, drop stashes, or run git write commands.

## Workflow

1. Call `list_machines` to inspect all registered machines, `last_seen_at`, and `stale` status.
2. Call `get_overview` (optionally filtered by `machine` if the user named one, or `pinned_only: true` when scoped to pinned/favorite repos) for per-machine totals (`repos`, `dirty`, `unpushed`, `stashes`, `worktrees`, `plan_files`, `attention_items`).
3. Page through `list_attention` with `limit: 50` (and optional `machine` / `severity` / `pinned_only: true` filter), following `next_cursor` until all relevant items or enough top items are collected. Do not pass `"null"` strings; omit optional keys when unused. Manage synced pins via `list_pinned_repos`, `pin_repo`, and `unpin_repo`.
4. For incremental monitoring ("what changed since last check"), call `list_changes` with `since` (Unix timestamp in seconds, optional `machine` and `pinned_only: true`) to see newly appeared and resolved attention items.

## Reporting Format

1. **Machine health first**: report any `stale: true` machines with their last-seen age.
2. **Per-machine overview**: short counts line per machine (`Colt-Shine`, `Pendragon`, etc.).
3. **Top items grouped by machine**, ordered by severity (`3` High, `2` Medium, `1` Low) and age:
   - Call out `unpushed_work` and `dirty_default_branch` first (risk of lost work or blocked pulls).
   - Summarize `loose_plan_files`, `old_stash`, `idle_worktree`, `far_behind`, and `pr_waiting` concisely.
4. Close with which repository looks highest-priority to inspect next (offering `repo-cleanup-plan` or `cross-machine-check` if useful).
