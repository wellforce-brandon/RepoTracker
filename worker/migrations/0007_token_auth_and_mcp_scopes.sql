ALTER TABLE machines ADD COLUMN revoked_at INTEGER;
ALTER TABLE machines ADD COLUMN revoked_reason TEXT;
ALTER TABLE machines ADD COLUMN last_auth_error TEXT;

ALTER TABLE machine_tokens ADD COLUMN exchanged_from_static INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS mcp_tokens (
  token_hash TEXT PRIMARY KEY,
  token_id TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('read', 'write')),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_mcp_tokens_revoked
  ON mcp_tokens(revoked_at, created_at DESC);
