import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const repository = sqliteTable("repository", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	name: text("name").notNull(),
	localPath: text("local_path"),
	githubUrl: text("github_url"),
	cloneUrl: text("clone_url"),
	defaultBranch: text("default_branch").notNull().default("main"),
	primaryLanguage: text("primary_language"),
	description: text("description"),
});

export const scanResult = sqliteTable("scan_result", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	repoId: integer("repo_id")
		.notNull()
		.references(() => repository.id),
	scannedAt: text("scanned_at").notNull(),
	localCommitHash: text("local_commit_hash"),
	localCommitMessage: text("local_commit_message"),
	localCommitDate: text("local_commit_date"),
	remoteCommitHash: text("remote_commit_hash"),
	remoteCommitDate: text("remote_commit_date"),
	syncStatus: text("sync_status").notNull().default("unknown"),
	aheadCount: integer("ahead_count").notNull().default(0),
	behindCount: integer("behind_count").notNull().default(0),
	currentBranch: text("current_branch"),
	hasUncommitted: integer("has_uncommitted", { mode: "boolean" }).notNull().default(false),
	openPrCount: integer("open_pr_count"),
	openIssueCount: integer("open_issue_count"),
	ciStatus: text("ci_status"),
});

export const userMeta = sqliteTable("user_meta", {
	repoId: integer("repo_id")
		.notNull()
		.references(() => repository.id)
		.unique(),
	notes: text("notes").notNull().default(""),
	devPorts: text("dev_ports").notNull().default("[]"),
	primaryUrl: text("primary_url"),
	isPinned: integer("is_pinned", { mode: "boolean" }).notNull().default(false),
	isArchived: integer("is_archived", { mode: "boolean" }).notNull().default(false),
});

export const tag = sqliteTable("tag", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	name: text("name").notNull().unique(),
	color: text("color").notNull().default("#6b7280"),
});

export const repoTag = sqliteTable("repo_tag", {
	repoId: integer("repo_id")
		.notNull()
		.references(() => repository.id),
	tagId: integer("tag_id")
		.notNull()
		.references(() => tag.id),
});

export const scanDirectory = sqliteTable("scan_directory", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	path: text("path").notNull().unique(),
	label: text("label"),
	enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
	addedAt: text("added_at").notNull(),
});

export const appConfig = sqliteTable("app_config", {
	key: text("key").primaryKey(),
	value: text("value").notNull(),
});

export const remoteCache = sqliteTable("remote_cache", {
	cacheKey: text("cache_key").primaryKey(),
	payloadJson: text("payload_json").notNull(),
	fetchedAt: integer("fetched_at").notNull(),
});
