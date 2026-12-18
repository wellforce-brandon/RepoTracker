CREATE TABLE IF NOT EXISTS pinned_repos (
  repo_key TEXT PRIMARY KEY,
  pinned_at INTEGER NOT NULL,
  pinned_by TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pinned_repos_at
  ON pinned_repos(pinned_at DESC);
