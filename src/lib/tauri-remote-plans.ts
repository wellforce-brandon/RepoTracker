import { invoke } from "@tauri-apps/api/core";

export type RemotePlanTargetKind = "cache" | "saved";
export type RemotePlanSourceKind = "remote_job" | "github_api";

export interface SavedRemotePlanMeta {
	machine_id: string;
	machine_name: string;
	repo_key: string;
	repo_name: string;
	rel_path: string;
	saved_path: string;
	source_kind: string;
	fetched_at: number;
	remote_modified_at: number | null;
	size_bytes: number;
	truncated: boolean;
}

export interface RemotePlanLocalCopy {
	meta: SavedRemotePlanMeta;
	content: string;
}

export interface GitHubPlanFileContent {
	path: string;
	content: string;
	size_bytes: number;
	truncated: boolean;
	git_ref: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
	return value === null || isFiniteNumber(value);
}

export function isSavedRemotePlanMeta(value: unknown): value is SavedRemotePlanMeta {
	if (!isRecord(value)) return false;
	return (
		typeof value.machine_id === "string" &&
		typeof value.machine_name === "string" &&
		typeof value.repo_key === "string" &&
		typeof value.repo_name === "string" &&
		typeof value.rel_path === "string" &&
		typeof value.saved_path === "string" &&
		typeof value.source_kind === "string" &&
		isFiniteNumber(value.fetched_at) &&
		isNullableNumber(value.remote_modified_at) &&
		isFiniteNumber(value.size_bytes) &&
		typeof value.truncated === "boolean"
	);
}

export function isRemotePlanLocalCopy(value: unknown): value is RemotePlanLocalCopy {
	if (!isRecord(value)) return false;
	return isSavedRemotePlanMeta(value.meta) && typeof value.content === "string";
}

export function isGitHubPlanFileContent(value: unknown): value is GitHubPlanFileContent {
	if (!isRecord(value)) return false;
	return (
		typeof value.path === "string" &&
		typeof value.content === "string" &&
		isFiniteNumber(value.size_bytes) &&
		typeof value.truncated === "boolean" &&
		(value.git_ref === null || typeof value.git_ref === "string")
	);
}

export async function getDefaultSavedFilesDir(): Promise<string> {
	const raw: unknown = await invoke("get_default_saved_files_dir_cmd");
	if (typeof raw !== "string") {
		throw new Error("Invalid response returned by get_default_saved_files_dir_cmd");
	}
	return raw;
}

export async function checkSavedFilesDirWarning(
	savedDir: string,
	scanRoots: string[],
): Promise<string | null> {
	const raw: unknown = await invoke("check_saved_files_dir_warning_cmd", {
		savedDir,
		scanRoots,
	});
	if (raw !== null && typeof raw !== "string") {
		throw new Error("Invalid response returned by check_saved_files_dir_warning_cmd");
	}
	return raw;
}

export async function saveRemotePlanCopy(args: {
	targetKind: RemotePlanTargetKind;
	customSavedDir?: string | null;
	machineId: string;
	machineName: string;
	repoKey: string;
	repoName: string;
	relPath: string;
	content: string;
	sourceKind: RemotePlanSourceKind;
	remoteModifiedAt: number | null;
	truncated: boolean;
}): Promise<SavedRemotePlanMeta> {
	const raw: unknown = await invoke("save_remote_plan_copy_cmd", {
		targetKind: args.targetKind,
		customSavedDir: args.customSavedDir ?? null,
		machineId: args.machineId,
		machineName: args.machineName,
		repoKey: args.repoKey,
		repoName: args.repoName,
		relPath: args.relPath,
		content: args.content,
		sourceKind: args.sourceKind,
		remoteModifiedAt: args.remoteModifiedAt,
		truncated: args.truncated,
	});
	if (!isSavedRemotePlanMeta(raw)) {
		throw new Error("Invalid response returned by save_remote_plan_copy_cmd");
	}
	return raw;
}

export async function readRemotePlanCopy(args: {
	targetKind: RemotePlanTargetKind;
	customSavedDir?: string | null;
	machineId: string;
	repoName: string;
	relPath: string;
}): Promise<RemotePlanLocalCopy | null> {
	const raw: unknown = await invoke("read_remote_plan_copy_cmd", {
		targetKind: args.targetKind,
		customSavedDir: args.customSavedDir ?? null,
		machineId: args.machineId,
		repoName: args.repoName,
		relPath: args.relPath,
	});
	if (raw === null) return null;
	if (!isRemotePlanLocalCopy(raw)) {
		throw new Error("Invalid response returned by read_remote_plan_copy_cmd");
	}
	return raw;
}

export async function openSavedPlanFile(filePath: string, allowedBaseDir: string): Promise<string> {
	const raw: unknown = await invoke("open_saved_plan_file_cmd", {
		filePath,
		allowedBaseDir,
	});
	if (typeof raw !== "string") {
		throw new Error("Invalid response returned by open_saved_plan_file_cmd");
	}
	return raw;
}

export async function revealSavedPlanFolder(
	filePath: string,
	allowedBaseDir: string,
): Promise<void> {
	await invoke("reveal_saved_plan_folder_cmd", {
		filePath,
		allowedBaseDir,
	});
}

export async function fetchGitHubPlanFile(args: {
	repoKey: string;
	relPath: string;
	gitRef?: string | null;
}): Promise<GitHubPlanFileContent> {
	const raw: unknown = await invoke("fetch_github_plan_file_cmd", {
		repoKey: args.repoKey,
		relPath: args.relPath,
		gitRef: args.gitRef ?? null,
	});
	if (!isGitHubPlanFileContent(raw)) {
		throw new Error("Invalid response returned by fetch_github_plan_file_cmd");
	}
	return raw;
}
