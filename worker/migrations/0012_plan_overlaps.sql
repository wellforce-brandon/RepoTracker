-- Phase 5: MCP-first overlap detection, clusters, dismissals, and snoozes

CREATE TABLE IF NOT EXISTS plan_overlaps (
  pair_key TEXT PRIMARY KEY,
  plan_a_key TEXT NOT NULL,
  plan_b_key TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK (relationship IN ('duplicate', 'supersedes', 'partial_overlap', 'related')),
  similarity REAL NOT NULL,
  reason TEXT,
  matched_phases_json TEXT,
  source TEXT NOT NULL CHECK (source IN ('ai', 'manual', 'heuristic')),
  model TEXT,
  hash_a TEXT,
  hash_b TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'resolved', 'superseded')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_overlaps_status ON plan_overlaps(status, similarity DESC);
CREATE INDEX IF NOT EXISTS idx_plan_overlaps_a ON plan_overlaps(plan_a_key);
CREATE INDEX IF NOT EXISTS idx_plan_overlaps_b ON plan_overlaps(plan_b_key);

CREATE TABLE IF NOT EXISTS overlap_dismissals (
  pair_key TEXT PRIMARY KEY,
  plan_a_key TEXT NOT NULL,
  plan_b_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('not_duplicate', 'snoozed')),
  snooze_until INTEGER,
  reason TEXT,
  hash_a TEXT,
  hash_b TEXT,
  similarity_at_dismiss REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_overlap_dismissals_kind ON overlap_dismissals(kind, snooze_until);
