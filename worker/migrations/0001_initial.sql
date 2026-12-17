CREATE TABLE IF NOT EXISTS machines (
  machine_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  os TEXT NOT NULL,
  git_version TEXT,
  app_version TEXT NOT NULL,
  last_seen_at INTEGER NOT NULL,
  last_snapshot_id TEXT,
  scan_interval_secs INTEGER NOT NULL DEFAULT 1800
);

CREATE TABLE IF NOT EXISTS snapshots (
  snapshot_id TEXT PRIMARY KEY,
  machine_id TEXT NOT NULL,
  scanned_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  repo_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_snapshots_machine_received
  ON snapshots(machine_id, received_at DESC);

CREATE TABLE IF NOT EXISTS repo_snapshots (
  snapshot_id TEXT NOT NULL,
  machine_id TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  scanned_at INTEGER NOT NULL,
  dirty_count INTEGER NOT NULL DEFAULT 0,
  ahead_count INTEGER NOT NULL DEFAULT 0,
  behind_count INTEGER NOT NULL DEFAULT 0,
  default_behind_origin INTEGER,
  worktree_count INTEGER NOT NULL DEFAULT 0,
  stash_count INTEGER NOT NULL DEFAULT 0,
  plan_file_count INTEGER NOT NULL DEFAULT 0,
  has_error INTEGER NOT NULL DEFAULT 0,
  state_json TEXT NOT NULL,
  PRIMARY KEY (snapshot_id, repo_key)
);

CREATE INDEX IF NOT EXISTS idx_repo_snapshots_machine_repo
  ON repo_snapshots(machine_id, repo_key, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_repo_snapshots_received
  ON repo_snapshots(received_at);

CREATE TABLE IF NOT EXISTS latest_repo_state (
  machine_id TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  snapshot_id TEXT NOT NULL,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  scanned_at INTEGER NOT NULL,
  dirty_count INTEGER NOT NULL DEFAULT 0,
  ahead_count INTEGER NOT NULL DEFAULT 0,
  behind_count INTEGER NOT NULL DEFAULT 0,
  default_behind_origin INTEGER,
  worktree_count INTEGER NOT NULL DEFAULT 0,
  stash_count INTEGER NOT NULL DEFAULT 0,
  plan_file_count INTEGER NOT NULL DEFAULT 0,
  has_error INTEGER NOT NULL DEFAULT 0,
  state_json TEXT NOT NULL,
  PRIMARY KEY (machine_id, repo_key)
);

CREATE INDEX IF NOT EXISTS idx_latest_repo_state_repo
  ON latest_repo_state(repo_key);

CREATE TABLE IF NOT EXISTS pull_requests (
  repo_key TEXT NOT NULL,
  pr_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  draft INTEGER NOT NULL DEFAULT 0,
  review_state TEXT NOT NULL,
  checks_state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  url TEXT NOT NULL,
  synced_at INTEGER NOT NULL,
  PRIMARY KEY (repo_key, pr_number)
);

CREATE INDEX IF NOT EXISTS idx_pull_requests_updated
  ON pull_requests(updated_at);

CREATE TABLE IF NOT EXISTS attention_items (
  item_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  machine_id TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  ref_name TEXT,
  severity INTEGER NOT NULL,
  age_secs INTEGER NOT NULL,
  reason TEXT NOT NULL,
  computed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attention_machine
  ON attention_items(machine_id, severity DESC, age_secs DESC);

CREATE INDEX IF NOT EXISTS idx_attention_kind
  ON attention_items(kind, severity DESC, age_secs DESC);

CREATE TABLE IF NOT EXISTS attention_config (
  key TEXT PRIMARY KEY,
  value_int INTEGER NOT NULL
);
