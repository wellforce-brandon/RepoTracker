# RepoTracker Agent Review Runbook (v1.18.0)

This runbook describes how coding agents (Claude Code, T3 Code, Codex, or Gemini) review plans, assign topic tags, confirm overlaps, and verify repository Prep using RepoTracker's MCP tools without needing any separate Worker LLM API key.

## Token Scope Requirements
- **Read-only checks** work with a `read`-scoped D1 MCP token (for example, through Wellforce MCP Hub):
  - `list_plans`, `get_plan`, `get_plan_progress`, `list_open_items`
  - `list_plans_needing_review`, `get_plan_for_review`, `list_tags`, `list_tag_suggestions`
  - `list_overlap_candidates`, `list_overlaps`, `get_overlap_cluster`, `find_similar_plans`
  - `list_prep_status`, `get_prep_questions`, `get_convention_health`
- **Writing review decisions to D1** requires a direct `write`-scoped D1 MCP token:
  - `set_plan_tags`, `set_plan_tag`, `set_plan_status`, `mark_reviewed`
  - `record_overlap`, `dismiss_overlap`, `resolve_overlap`
  - `mark_repo_prepped`, `record_prep_answers`
- RepoTracker's scanner and Worker **never edit repository files**. File edits (`status:`, `tags:`, and `Merge into`) happen only through desktop-confirmed actions or coding agent branches.

## Workflow 1: Review New or Changed Plans (Tags & Status)
1. Call `list_tags()` once to load the active taxonomy (`categories` and `subtopics`).
2. Call `list_plans_needing_review(limit=25)` to fetch plans whose `content_hash` changed since the last review.
3. For each plan:
   - Call `get_plan_for_review(repo_key, path)` to inspect its title, excerpt, phase headings, `content_hash`, and current keyword tags.
   - Skip plans returning `restricted: true` (`counts_only` or `local_only` repos).
   - Pick 1 to 3 tags from the active taxonomy. If a genuinely new subtopic is needed, include it in `tags` and RepoTracker will queue it automatically in `tag_proposals` rather than mutating the taxonomy.
   - Call `set_plan_tags(repo_key, path, tags=[...], source="ai", model="<your-model>", content_hash="<hash>")`.
     - If the plan changed while you were reviewing, the Worker returns `ignored_reason: "stale_hash"` so stale labels are never written.
     - If Brandon already set manual tags or frontmatter tags, precedence (`frontmatter > manual > AI > keyword`) keeps those intact.
   - If the plan's text clearly shows it is completed, parked, dropped, or superseded (and it lacks frontmatter `status:`), call `set_plan_status(repo_key, path, status="...", source="ai", model="<your-model>", content_hash="<hash>")`.
   - If no tag changes were needed, call `mark_reviewed(repo_key, path, content_hash="<hash>", model="<your-model>")`.

## Workflow 2: Confirm or Dismiss Plan Overlaps
1. Call `list_overlap_candidates(min_similarity=0.82, limit=25)`.
   - Candidates are prefiltered to same-repo or same-owner shared-category pairs and include matched phase headings.
2. For each candidate pair, inspect both plans with `get_plan_for_review(repo_key, path)` or `get_plan_progress(repo_key, path)`.
3. Decide:
   - **Confirmed overlap:** Call `record_overlap(plan_a_key, plan_b_key, relationship="duplicate|supersedes|partial_overlap|related", similarity=<score>, reason="<one-sentence explanation>", model="<your-model>", hash_a, hash_b)`.
   - **False positive:** Call `dismiss_overlap(plan_a_key, plan_b_key, reason="<why distinct>", similarity=<score>, hash_a, hash_b)`. Dismissed pairs stay hidden unless a plan hash changes and similarity increases by at least `0.10`.
4. Before starting a brand new plan in a repo, call `find_similar_plans(repo_key, path)` to check if an existing plan already covers the same scope.

## Workflow 3: Verify Repo Prep Answer Parity
1. Call `list_prep_status(state="done")` to find repos whose scan confirmed `.repotracker/config.yml`, a passing `coverage-v<N>.json`, and a backup directory.
2. Call `get_prep_questions(repo_key)` to retrieve the 8 to 12 repo-specific verification questions.
3. Answer each question from the backed-up original instruction files (`.repotracker/prep/backup-<date>/`) and separately from the restructured files (`AGENTS.md` / `CLAUDE.md`).
4. Call `record_prep_answers(repo_key, status="passed|mismatch", mismatches=[...])`. Any mismatch flags the repo as `needs_attention` in D1.
