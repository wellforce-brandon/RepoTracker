---
name: cross-machine-check
description: Compare repositories across paired machines to find diverged branches, unpushed commits, and machine-only work before pulling or switching machines.
user-invocable: true
argument-hint: [optional: repo_key or short repo name]
---

# Cross-Machine Check

Compare repository state across the user's machines using read-only RepoTracker MCP tools so work on one machine does not get overwritten or forgotten on the other.

## Tool Calling Rules

- Use only read-only RepoTracker MCP tools (`list_machines`, `compare_machines`, `get_repo`, `list_repos`).
- Never push, pull, checkout, or reset anything automatically.

## Workflow

1. Call `list_machines` first and note if either machine is `stale: true` (if one machine is stale, state the age of its snapshot up front because local edits may exist since then).
2. If a single repository was named without a full `repo_key`, look it up via `list_repos`.
3. Call `compare_machines` with `only_diff: true` (or `repo_key` if scoped to one repo, or `pinned_only: true` if the user asks only about pinned/favorite repos), `limit: 50`, paging through `next_cursor` until all differing repos are loaded. Note: Worker snapshots already exclude uncloned GitHub-only rows.
4. For high-risk diverged repos (different commit SHAs, both machines ahead, or dirty working trees on both sides), call `get_repo` without a `machine` filter to inspect `ahead`, `behind`, `default_behind_origin`, `working_tree`, and `plan_files` side by side.

## Reporting Format

1. **Diverged or active on both machines (highest risk)**: repos where both machines have unpushed commits, dirty working trees, or different non-default branches.
2. **One machine ahead or dirty**: repos where one machine holds uncommitted edits, stashes, or unpushed commits missing from the other.
3. **Branch / commit mismatch (clean)**: repos sitting on different branches or commit SHAs without dirty edits.
4. **Present on one machine only**: repos cloned on only one machine.
5. **Recommended sync order**: specify machine-by-machine steps (for example: commit and push from the secondary host first, fetch and pull on the primary desktop second, or review stashes/plan files before pulling main).
