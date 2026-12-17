import { getDb } from "@/lib/drizzle-bridge";

// TODO: Replace with Drizzle migrations (drizzle-kit generate + migrate) in Phase 2.
// The source of truth for the schema is src/db/schema.ts.
// This file must stay in sync with schema.ts until migrations are implemented.
const CREATE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS repository (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  local_path TEXT,
  github_url TEXT,
  clone_url TEXT,
  default_branch TEXT NOT NULL DEFAULT 'main',
  primary_language TEXT,
  description TEXT
);

CREATE TABLE IF NOT EXISTS scan_result (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo_id INTEGER NOT NULL REFERENCES repository(id),
  scanned_at TEXT NOT NULL,
  local_commit_hash TEXT,
  local_commit_message TEXT,
  local_commit_date TEXT,
  remote_commit_hash TEXT,
  remote_commit_date TEXT,
  sync_status TEXT NOT NULL DEFAULT 'unknown',
  ahead_count INTEGER NOT NULL DEFAULT 0,
  behind_count INTEGER NOT NULL DEFAULT 0,
  current_branch TEXT,
  has_uncommitted INTEGER NOT NULL DEFAULT 0,
  open_pr_count INTEGER,
  open_issue_count INTEGER,
  ci_status TEXT
);

CREATE TABLE IF NOT EXISTS user_meta (
  repo_id INTEGER NOT NULL REFERENCES repository(id) UNIQUE,
  notes TEXT NOT NULL DEFAULT '',
  dev_ports TEXT NOT NULL DEFAULT '[]',
  primary_url TEXT,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tag (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#6b7280'
);

CREATE TABLE IF NOT EXISTS repo_tag (
  repo_id INTEGER NOT NULL REFERENCES repository(id),
  tag_id INTEGER NOT NULL REFERENCES tag(id)
);

CREATE TABLE IF NOT EXISTS scan_directory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL UNIQUE,
  label TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  added_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS remote_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
`;

export async function initDatabase(): Promise<void> {
	const database = await getDb();
	const statements = CREATE_TABLES_SQL.split(";")
		.map((s) => s.trim())
		.filter((s) => s.length > 0);

	for (const sql of statements) {
		await database.execute(sql);
	}
}
