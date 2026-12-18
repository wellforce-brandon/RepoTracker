---
name: repo-cleanup-plan
description: Build a safe, non-destructive cleanup plan for one repository's idle worktrees, old stashes, merged branches, and loose plan files.
user-invocable: true
argument-hint: <repo_key or repo name, plus optional machine slug>
---

# Repo Cleanup Plan

Inspect one repository's stale worktrees, stashes, branches, and loose plan files using read-only RepoTracker MCP tools, then propose copy-pasteable commands for Brandon to review and run himself.

## Safety Rules

- Strictly read-only. Never run `git worktree remove`, `git worktree prune`, `git branch -d`, `git branch -D`, `git stash drop`, or `git clean`.
- Only mark a branch or worktree as safe to remove when RepoTracker data confirms it is clean, merged into the default branch, or prunable. Flag dirty worktrees, unpushed commits, and old stashes clearly as requiring manual inspection first.

## Workflow

1. Resolve the target `repo_key`:
   - If the user passed a full `host/owner/repo` key, call `get_repo` with `repo_key` (and optional `machine`).
   - If they passed a short name (e.g., `tcg`), call `list_repos` and page via `next_cursor` to match the exact `repo_key`.
2. Inspect inline `branches`, `working_tree`, `worktrees`, and `stashes` returned by `get_repo`. Notice `get_repo` caps inline arrays at 25 entries and sets `truncated_sections`.
3. Whenever `worktrees` or `stashes` appear in `truncated_sections` (or to filter specifically), page through `list_worktrees` (checking `idle: true`, `prunable: true`, `merged: true`) and `list_stashes` following `next_cursor`.
4. Also call `list_attention` filtered if helpful, and `list_prs` for open PR context before suggesting deleting branches.

## Output Plan Format

Organize the cleanup plan per machine into three buckets:

1. **Inspect before touching (contains dirty edits, untracked files, or unpushed commits)**:
   - List each stash (`stash@{N}`, branch, age, subject if not redacted), dirty worktree, or loose plan file under `tasks/` / `plans/`, plus safe read-only preview commands (`git stash show -p stash@{N}`, `git -C <path> status -sb`).
2. **Verify merged / idle candidates**:
   - Group merged or `30+` day idle clean worktrees and merged local-only branches. Explain why each looks safe or risky.
3. **Copy-pasteable command sequence for Brandon**:
   - Order commands safely: prune stale metadata first (`git worktree prune -n` dry run first), inspect stashes before `git stash drop`, remove confirmed merged worktrees/branches using safe non-force commands (`git worktree remove`, `git branch -d`). Remind which machine each command applies to (`Colt-Shine` vs `Pendragon`).
