-- v1.18 Phase 3: Repo Prep workflow state, key-question checks, and plan identity

CREATE TABLE IF NOT EXISTS repo_prep_state (
  repo_key TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'not_started',
  convention_version INTEGER NOT NULL DEFAULT 0,
  target_version INTEGER NOT NULL DEFAULT 1,
  branch TEXT,
  sent_at INTEGER,
  sent_via TEXT,
  agent_done_at INTEGER,
  verified_at INTEGER,
  updated_at INTEGER NOT NULL,
  notes TEXT,
  questions_json TEXT,
  answers_json TEXT,
  answer_check_status TEXT
);

CREATE INDEX IF NOT EXISTS idx_repo_prep_state_state
  ON repo_prep_state(state);
