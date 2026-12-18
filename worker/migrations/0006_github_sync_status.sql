CREATE TABLE IF NOT EXISTS github_sync_status (
  owner TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  message TEXT,
  updated_at INTEGER NOT NULL
);
