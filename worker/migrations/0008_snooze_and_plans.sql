-- 0008_snooze_and_plans.sql: Attention snooze/acknowledge table

CREATE TABLE IF NOT EXISTS attention_snoozes (
  item_key TEXT PRIMARY KEY,
  snoozed_until INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  snoozed_by TEXT NOT NULL,
  snoozed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attention_snoozes_until
  ON attention_snoozes(snoozed_until);
