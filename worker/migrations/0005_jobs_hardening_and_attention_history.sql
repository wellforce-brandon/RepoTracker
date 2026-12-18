ALTER TABLE machines ADD COLUMN accept_jobs_from TEXT NOT NULL DEFAULT '"any"';
ALTER TABLE machines ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
UPDATE machines SET role = 'admin' WHERE machine_id = 'colt-shine';

ALTER TABLE remote_jobs ADD COLUMN lease_expires_at INTEGER;
UPDATE remote_jobs
SET lease_expires_at = CAST(started_at AS INTEGER) + 600
WHERE status = 'running' AND started_at IS NOT NULL AND lease_expires_at IS NULL;

ALTER TABLE attention_items ADD COLUMN first_seen_at INTEGER;
ALTER TABLE attention_items ADD COLUMN resolved_at INTEGER;
UPDATE attention_items SET first_seen_at = computed_at WHERE first_seen_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attention_changes
  ON attention_items(resolved_at, first_seen_at);
