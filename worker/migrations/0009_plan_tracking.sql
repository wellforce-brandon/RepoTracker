-- v1.18 Phase 1: repo aliases, plan change events, and merged PR evidence

CREATE TABLE IF NOT EXISTS repo_aliases (
  alias_key TEXT PRIMARY KEY,
  canonical_key TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_repo_aliases_canonical
  ON repo_aliases(canonical_key);

CREATE TABLE IF NOT EXISTS plan_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  machine_id TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  plan_path TEXT NOT NULL,
  title TEXT,
  detail TEXT,
  occurred_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_events_occurred
  ON plan_events(occurred_at DESC);

CREATE TABLE IF NOT EXISTS merged_pull_requests (
  repo_key TEXT NOT NULL,
  pr_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  head_ref_name TEXT,
  merged_at INTEGER NOT NULL,
  url TEXT NOT NULL,
  synced_at INTEGER NOT NULL,
  PRIMARY KEY (repo_key, pr_number)
);

CREATE INDEX IF NOT EXISTS idx_merged_prs_repo_merged
  ON merged_pull_requests(repo_key, merged_at DESC);
