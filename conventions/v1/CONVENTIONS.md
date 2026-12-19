# RepoTracker Conventions (v1)

This file is the single source of truth for how coding agents create and maintain plans in this repository.

## Plan Location & Naming

- Save every new plan to `tasks/` as `YYYY-MM-DD-slug.md` (for example, `tasks/2026-12-19-auth-refresh.md`).
- Start from `.repotracker/templates/plan.md`.
- If a plan has companion documents, share the same base slug with `-plan.md`, `-spec.md`, and `-handoff.md` suffixes so RepoTracker groups them into one family.

## Status Frontmatter

Every plan starts with YAML frontmatter keeping `status:` current:

```yaml
---
id: unique-slug-or-uuid
status: active   # active | done | dropped | parked
branch: feat/optional-branch-name
created: YYYY-MM-DD
---
```

- Set `status: active` when starting work.
- Set `status: done` when implementation and verification finish.
- Set `status: parked` when intentionally pausing work for later.
- Set `status: dropped` when abandoning or superseding an idea.
- Keep `id:` unchanged if you rename or move the file so history stays linked.

## Phases & Checklists

- Organize multi-step work under numbered phase headings (`## Phase 1: Foundation`, `## Phase 2: Core`, `## Phase 3: Polish`, `## Phase 4: Ship`).
- Use `### Step N:` for implementation steps nested inside a phase.
- Use standard checkboxes (`- [ ]` open, `- [x]` complete, `- [~]` in progress, `- [-]` dropped) and check them off as each step finishes.
- Place out-of-scope or future items under a `## Deferred` heading so they do not count against active progress.

## Lessons Learned & Gotchas

- End every plan with a `## Lessons Learned / Gotchas` section capturing non-obvious edge cases, environment traps, and fixes discovered during execution.
