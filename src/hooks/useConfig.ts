import { eq } from "drizzle-orm";
import { appConfig } from "@/db/schema";
import { db } from "@/lib/drizzle-bridge";

export type ConfigKey =
	| "setup_complete"
	| "gh_username"
	| "personal_owners"
	| "theme"
	| "view_mode"
	| "stale_threshold_days"
	| "scan_history_limit"
	| "excluded_repos"
	| "ssh_remote_host"
	| "scan_interval_minutes"
	| "skip_sync_hours"
	| "handoff_dir"
	| "saved_files_dir"
	| "plan_viewer_mode"
	| "plan_visual_layout"
	| "plan_board_grouping"
	| "pinned_repos"
	| "t3_provider"
	| "t3_model"
	| "t3_auto_save_handoff"
	| "enforce_auto_update"
	| "ui_experience_mode"
	| "default_start_view"
	| "home_guide_dismissed";

const DEFAULTS: Partial<Record<ConfigKey, string>> = {
	theme: "dark",
	view_mode: "compact",
	stale_threshold_days: "30",
	scan_history_limit: "10",
	ssh_remote_host: "",
	personal_owners: "",
	scan_interval_minutes: "30",
	skip_sync_hours: "3",
	handoff_dir: "tasks/handoffs",
	saved_files_dir: "",
	plan_viewer_mode: "rendered",
	plan_visual_layout: "timeline",
	plan_board_grouping: "phase",
	pinned_repos: "[]",
	t3_provider: "",
	t3_model: "",
	t3_auto_save_handoff: "false",
	enforce_auto_update: "false",
	ui_experience_mode: "everyday",
	default_start_view: "home",
	home_guide_dismissed: "false",
};

export async function getConfig(key: ConfigKey): Promise<string | null> {
	const rows = await db.select().from(appConfig).where(eq(appConfig.key, key));
	const row = rows[0];
	if (!row) {
		return DEFAULTS[key] ?? null;
	}
	return row.value;
}

export async function setConfig(key: ConfigKey, value: string): Promise<void> {
	await db
		.insert(appConfig)
		.values({ key, value })
		.onConflictDoUpdate({ target: appConfig.key, set: { value } });
}

export async function isSetupComplete(): Promise<boolean> {
	const val = await getConfig("setup_complete");
	return val === "true";
}
