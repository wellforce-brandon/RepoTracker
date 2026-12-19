export interface RepoPrepSummary {
	config_present: boolean;
	convention_version?: number | null;
	local_only?: boolean;
	counts_only?: boolean;
	instruction_file_count?: number;
	marked_block_count?: number;
	coverage_report_version?: number | null;
	coverage_report_passed?: boolean;
	backup_dir_present?: boolean;
}

export interface DetectedInstructionFile {
	path: string;
	size_bytes: number;
	has_marked_block: boolean;
	block_version?: number | null;
	block_sha?: string | null;
	imports_agents_md: boolean;
}

export interface PrepKeyQuestion {
	id: string;
	question: string;
	category: string;
}

export interface PrepScanReport {
	repo_key: string;
	repo_name: string;
	repo_path: string;
	owner?: string | null;
	is_shared_org: boolean;
	dirty: boolean;
	detached: boolean;
	mid_merge_or_rebase: boolean;
	instruction_files: DetectedInstructionFile[];
	has_cursor_rules: boolean;
	plan_folders: string[];
	tasks_gitignored: boolean;
	ci_markdown_workflows: string[];
	has_codeowners: boolean;
	config_present: boolean;
	convention_version?: number | null;
	target_version: number;
	local_only: boolean;
	counts_only: boolean;
	coverage_report_version?: number | null;
	coverage_report_passed: boolean;
	backup_dir_present: boolean;
	warnings: string[];
	conflicts: string[];
	key_questions: PrepKeyQuestion[];
}

export type PrepHandoffMode = "initial" | "upgrade" | "remove";

export interface PrepHandoffBundle {
	repo_key: string;
	repo_name: string;
	repo_path: string;
	mode: PrepHandoffMode;
	branch_name: string;
	target_version: number;
	warnings: string[];
	prompt: string;
}

export interface PrepT3LaunchResult {
	launched_via: string;
	thread_id?: string | null;
	link?: string | null;
	fallback_url?: string | null;
	clipboard_required: boolean;
	message: string;
}

export interface RepoPlanOverride {
	local_only: boolean;
	counts_only: boolean;
	plan_globs: string[];
	plan_ignores: string[];
}

export interface WorkerPrepStateItem {
	repo_key: string;
	state: string;
	convention_version: number;
	target_version: number;
	branch?: string | null;
	sent_at?: number | null;
	sent_via?: string | null;
	agent_done_at?: number | null;
	verified_at?: number | null;
	updated_at: number;
	notes?: string | null;
	answer_check_status?: string | null;
}

export interface WorkerPrepStatusResponse {
	target_convention_version: number;
	repos: WorkerPrepStateItem[];
}

export interface LocalConventionHealth {
	score: number;
	fixes: string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
	return typeof v === "string";
}

function isBoolean(v: unknown): v is boolean {
	return typeof v === "boolean";
}

function isNumber(v: unknown): v is number {
	return typeof v === "number" && Number.isFinite(v);
}

function isStringArray(v: unknown): v is string[] {
	return Array.isArray(v) && v.every(isString);
}

export function isPrepScanReport(v: unknown): v is PrepScanReport {
	if (!isRecord(v)) return false;
	return (
		isString(v.repo_key) &&
		isString(v.repo_name) &&
		isString(v.repo_path) &&
		isBoolean(v.is_shared_org) &&
		isBoolean(v.dirty) &&
		isBoolean(v.detached) &&
		isBoolean(v.config_present) &&
		isNumber(v.target_version) &&
		isStringArray(v.warnings) &&
		isStringArray(v.conflicts) &&
		Array.isArray(v.instruction_files) &&
		Array.isArray(v.key_questions)
	);
}

export function isPrepHandoffBundle(v: unknown): v is PrepHandoffBundle {
	if (!isRecord(v)) return false;
	return (
		isString(v.repo_key) &&
		isString(v.repo_name) &&
		isString(v.repo_path) &&
		(v.mode === "initial" || v.mode === "upgrade" || v.mode === "remove") &&
		isString(v.branch_name) &&
		isNumber(v.target_version) &&
		isStringArray(v.warnings) &&
		isString(v.prompt)
	);
}

export function isPrepT3LaunchResult(v: unknown): v is PrepT3LaunchResult {
	if (!isRecord(v)) return false;
	return isString(v.launched_via) && isBoolean(v.clipboard_required) && isString(v.message);
}

export function isRepoPlanOverride(v: unknown): v is RepoPlanOverride {
	if (!isRecord(v)) return false;
	return (
		isBoolean(v.local_only) &&
		isBoolean(v.counts_only) &&
		isStringArray(v.plan_globs) &&
		isStringArray(v.plan_ignores)
	);
}

export function isWorkerPrepStateItem(v: unknown): v is WorkerPrepStateItem {
	if (!isRecord(v)) return false;
	return (
		isString(v.repo_key) &&
		isString(v.state) &&
		isNumber(v.convention_version) &&
		isNumber(v.target_version) &&
		isNumber(v.updated_at)
	);
}

export function isWorkerPrepStatusResponse(v: unknown): v is WorkerPrepStatusResponse {
	if (!isRecord(v)) return false;
	return (
		isNumber(v.target_convention_version) &&
		Array.isArray(v.repos) &&
		v.repos.every(isWorkerPrepStateItem)
	);
}

const DATED_PLAN_RE = /(?:^|\/)\d{4}-\d{2}-\d{2}-/;
const DAY_SECS = 86400;

export function computeLocalConventionHealth(input: {
	repoKey?: string;
	remoteUrl?: string | null;
	prepSummary?: RepoPrepSummary | null;
	plansTruncated?: boolean;
	plans?: Array<{
		path: string;
		is_handoff: boolean;
		modified_at: number;
		committed: boolean;
		frontmatter_status?: string | null;
		open_tasks: number;
		done_tasks: number;
		partial_tasks?: number;
		phases?: unknown[];
	}>;
	targetVersion?: number;
}): LocalConventionHealth {
	const targetVersion = input.targetVersion ?? 1;
	const nowSecs = Math.floor(Date.now() / 1000);
	const prep = input.prepSummary ?? null;
	const fixes: string[] = [];

	let configPoints = 0;
	if (prep?.local_only) {
		configPoints = 25;
	} else if (prep?.config_present && (prep.convention_version ?? 0) >= targetVersion) {
		configPoints = 25;
	} else if (prep?.config_present) {
		configPoints = 12;
		fixes.push(`Upgrade .repotracker/config.yml to convention_version: ${targetVersion}.`);
	} else {
		fixes.push(`Run Prep to add .repotracker/config.yml or mark local-only.`);
	}

	let blockPoints = 20;
	if (!prep?.local_only) {
		const instCount = prep?.instruction_file_count ?? 0;
		const blockCount = prep?.marked_block_count ?? 0;
		if (instCount > 0 && blockCount < instCount) {
			blockPoints = Math.round((blockCount / instCount) * 20);
			fixes.push(`Add RepoTracker block to all ${instCount} instruction file(s).`);
		} else if (instCount === 0 && !prep?.config_present) {
			blockPoints = 0;
			fixes.push("Add AGENTS.md with the RepoTracker conventions block.");
		}
	}

	const plans = input.plans ?? [];
	const cutoff90d = nowSecs - 90 * DAY_SECS;
	const recentPlans = plans.filter((p) => !p.is_handoff && p.modified_at >= cutoff90d);
	let recentPoints = 25;
	if (recentPlans.length > 0) {
		let total = 0;
		for (const p of recentPlans) {
			let s = 0;
			if (p.frontmatter_status) s += 1;
			if (DATED_PLAN_RE.test(p.path.replace(/\\/g, "/"))) s += 1;
			if (p.open_tasks + p.done_tasks + (p.partial_tasks ?? 0) > 0 || (p.phases?.length ?? 0) > 0) {
				s += 1;
			}
			total += s / 3;
		}
		recentPoints = Math.round((total / recentPlans.length) * 25);
		if (recentPoints < 25) {
			fixes.push(
				"Add status: frontmatter, dated filenames, and phases/checkboxes to recent plans.",
			);
		}
	}

	const cutoff14d = nowSecs - 14 * DAY_SECS;
	const oldUncommitted = plans.filter(
		(p) => !p.is_handoff && !p.committed && p.modified_at > 0 && p.modified_at < cutoff14d,
	);
	let hygienePoints = 15;
	if (oldUncommitted.length > 0) {
		hygienePoints -= 8;
		fixes.push(`Commit or clean up ${oldUncommitted.length} uncommitted plan(s) older than 14d.`);
	}
	if (input.plansTruncated) {
		hygienePoints -= 7;
		fixes.push("Add plan_ignores in .repotracker/config.yml to stop plan truncation.");
	}

	let identityPoints = 15;
	if (input.repoKey?.startsWith("local:") && Boolean(input.remoteUrl)) {
		identityPoints = 0;
		fixes.push("Normalize origin remote or add repo_aliases so this repo dedups across machines.");
	}

	return {
		score: configPoints + blockPoints + recentPoints + hygienePoints + identityPoints,
		fixes,
	};
}
