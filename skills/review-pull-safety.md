# Review Pull Safety Before Syncing Main

Use this skill when Brandon asks whether behind or out-of-sync repositories are safe to pull/fast-forward without wiping out local uncommitted or untracked work.

## Workflow
1. Call `review_pull_safety` (defaults to `only_behind: true`). Pass optional `machine` (`colt-shine`, `pendragon`), `repo_key`, or `verdict` (`safe_fast_forward`, `needs_stash_non_overlapping`, `blocked_collision`, `blocked_conflict`, `diverged_unpushed`).
2. Group results clearly by verdict for Brandon:
   - **Safe Fast-Forward (`safe_fast_forward`)**: clean default branch (`ahead == 0`, zero colliding files, zero merge-tree conflicts). Note any untouched non-colliding `local_untracked_files` explicitly so Brandon knows they stay untouched. Recommend `git pull --ff-only`.
   - **Needs Review / Safety Stash (`needs_stash_non_overlapping`)**: tracked edits exist outside incoming remote files (`local_staged_files` / `local_modified_files`). List the exact files and recommend reviewing or stashing (`git stash push -u`) before pulling.
   - **Blocked (`blocked_collision` / `blocked_conflict`)**: name the exact `overlapping_local_files` and `merge_tree_conflicts` that would block or conflict with `origin/<default>`. Do not tell Brandon to run destructive clean/reset commands.
   - **Unpushed or Other Branch (`diverged_unpushed` / `not_on_default_branch`)**: highlight `ahead_count` unpushed commits or active feature branch so forgotten work is pushed or reviewed first.
3. If `analysis_depth` is `"summary_fallback"` (from an older scanner version) and dirty files exist, advise re-scanning on that machine (`repotracker review-pull`) before pulling.
4. For local batch updates of clean fast-forwardable repositories on one machine, advise `repotracker pull-safe --fetch` (dry-run by default) followed by `repotracker pull-safe --apply` after Brandon confirms. Never suggest `--apply` for colliding, dirty, or diverged repos.
5. For any repository that is stuck or needs manual triage, call `generate_repo_handoff` (MCP tool #20, optional `handoff_dir` defaulting to `tasks/handoffs`) or run `repotracker handoff --repo <PATH> [--handoff-dir <REL_PATH>] [--write]` to generate (and optionally save, creating the folder if missing) the deterministic Markdown resolution brief with hard safety guardrails.
6. For clean `safe_fast_forward` repositories on a remote machine with `allow_remote_actions` enabled, you can queue an allowlisted remote job via `request_remote_pull_safe` (`machine_id`, optional `repo_keys`, optional `pinned_only: true`, optional `fetch`), trigger a fresh scan with `request_remote_rescan`, monitor status with `list_remote_jobs`, or cancel a queued pending job with `cancel_remote_job`. The target machine re-checks safety live before running strict `--ff-only` and never touches dirty, colliding, or diverged repos.
7. When Brandon asks to inspect or update only his pinned/favorite repos, pass `pinned_only: true` to `review_pull_safety` or `request_remote_pull_safe`, and manage synced pins with `list_pinned_repos`, `pin_repo`, and `unpin_repo`.
