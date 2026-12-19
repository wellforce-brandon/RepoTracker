-- Phase 4: MCP-first AI topic tags, taxonomy, proposals, and review queue

CREATE TABLE IF NOT EXISTS taxonomy_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  taxonomy_version INTEGER NOT NULL DEFAULT 1,
  max_categories INTEGER NOT NULL DEFAULT 12,
  max_subtopics_per_category INTEGER NOT NULL DEFAULT 8,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO taxonomy_state (id, taxonomy_version, max_categories, max_subtopics_per_category, updated_at)
VALUES (1, 1, 12, 8, strftime('%s', 'now'));

CREATE TABLE IF NOT EXISTS tags (
  tag_slug TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('category', 'subtopic')),
  parent_slug TEXT,
  taxonomy_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO tags (tag_slug, label, kind, parent_slug, taxonomy_version, created_at, updated_at) VALUES
  ('coding', 'Coding', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('design', 'Design', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('ai-agents', 'AI & Agents', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('integration', 'Integration', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('ops-reporting', 'Ops & Reporting', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('research', 'Research', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('infra', 'Infra', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('security', 'Security', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('process', 'Process', 'category', NULL, 1, strftime('%s', 'now'), strftime('%s', 'now'));

CREATE TABLE IF NOT EXISTS plan_tags (
  plan_key TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  path TEXT NOT NULL,
  tag_slug TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('frontmatter', 'manual', 'ai', 'keyword')),
  confidence REAL,
  model TEXT,
  content_hash TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (plan_key, tag_slug, source)
);

CREATE INDEX IF NOT EXISTS idx_plan_tags_plan ON plan_tags(plan_key);
CREATE INDEX IF NOT EXISTS idx_plan_tags_tag ON plan_tags(tag_slug);
CREATE INDEX IF NOT EXISTS idx_plan_tags_repo ON plan_tags(repo_key);

CREATE TABLE IF NOT EXISTS tag_proposals (
  proposal_id TEXT PRIMARY KEY,
  normalized_slug TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('category', 'subtopic')),
  parent_slug TEXT,
  reason TEXT,
  proposed_by_model TEXT,
  plan_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'mapped', 'rejected')),
  mapped_to_slug TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tag_proposals_status ON tag_proposals(status, plan_count DESC);

CREATE TABLE IF NOT EXISTS plan_review_state (
  plan_key TEXT PRIMARY KEY,
  repo_key TEXT NOT NULL,
  path TEXT NOT NULL,
  last_reviewed_hash TEXT,
  reviewed_at INTEGER,
  reviewed_by_model TEXT,
  status_override TEXT,
  status_source TEXT,
  status_updated_at INTEGER,
  manual_tags_cleared INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_review_repo ON plan_review_state(repo_key);
