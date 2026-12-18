CREATE TABLE IF NOT EXISTS machine_tokens (
  token_hash TEXT PRIMARY KEY,
  machine_id TEXT NOT NULL,
  label TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_machine_tokens_machine
  ON machine_tokens(machine_id, revoked_at);

CREATE TABLE IF NOT EXISTS pairing_codes (
  code_id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  code_hint TEXT NOT NULL,
  suggested_machine_id TEXT,
  suggested_display_name TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  used_by_machine_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_pairing_codes_expires
  ON pairing_codes(expires_at, used_at);
