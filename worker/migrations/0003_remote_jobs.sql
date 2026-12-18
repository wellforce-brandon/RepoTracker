ALTER TABLE machines ADD COLUMN agent_last_seen_at INTEGER;
ALTER TABLE machines ADD COLUMN allow_remote_actions INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS remote_jobs (
  job_id TEXT PRIMARY KEY,
  machine_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  started_at INTEGER,
  completed_at INTEGER,
  result_json TEXT,
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_remote_jobs_machine_status
  ON remote_jobs(machine_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_remote_jobs_created
  ON remote_jobs(created_at DESC);
