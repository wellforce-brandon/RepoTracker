import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-shell";

export interface T3ModelOption {
	provider: string;
	model: string;
	label: string;
	is_default: boolean;
}

export interface T3Status {
	available: boolean;
	binary_path: string | null;
	version: string | null;
	source: string;
	default_provider?: string | null;
	default_model?: string | null;
	model_options?: T3ModelOption[];
}

export interface T3LaunchResult {
	thread_id: string;
	project_id: string | null;
	link: string | null;
	title: string | null;
	saved_relative_path: string | null;
	focused: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isNullableString(value: unknown): value is string | null {
	return value === null || typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function isT3ModelOption(value: unknown): value is T3ModelOption {
	if (!isRecord(value)) return false;
	return (
		isString(value.provider) &&
		isString(value.model) &&
		isString(value.label) &&
		isBoolean(value.is_default)
	);
}

export function isT3Status(value: unknown): value is T3Status {
	if (!isRecord(value)) return false;
	return (
		isBoolean(value.available) &&
		(value.binary_path === undefined || isNullableString(value.binary_path)) &&
		(value.version === undefined || isNullableString(value.version)) &&
		isString(value.source) &&
		(value.default_provider === undefined || isNullableString(value.default_provider)) &&
		(value.default_model === undefined || isNullableString(value.default_model)) &&
		(value.model_options === undefined ||
			(Array.isArray(value.model_options) && value.model_options.every(isT3ModelOption)))
	);
}

export function isT3LaunchResult(value: unknown): value is T3LaunchResult {
	if (!isRecord(value)) return false;
	return (
		isString(value.thread_id) &&
		(value.project_id === undefined || isNullableString(value.project_id)) &&
		(value.link === undefined || isNullableString(value.link)) &&
		(value.title === undefined || isNullableString(value.title)) &&
		(value.saved_relative_path === undefined || isNullableString(value.saved_relative_path)) &&
		isBoolean(value.focused)
	);
}

export async function detectT3Launcher(): Promise<T3Status> {
	const raw: unknown = await invoke("detect_t3_launcher_cmd");
	if (!isT3Status(raw)) {
		throw new Error("Invalid response returned by detect_t3_launcher_cmd");
	}
	return raw;
}

export async function launchT3Handoff(args: {
	path: string;
	repoName: string;
	prompt: string;
	title?: string;
	saveHandoffFile?: boolean;
	handoffDir?: string;
	provider?: string;
	model?: string;
	focusApp?: boolean;
}): Promise<T3LaunchResult> {
	const raw: unknown = await invoke("launch_t3_handoff_cmd", {
		path: args.path,
		repoName: args.repoName,
		prompt: args.prompt,
		title: args.title ?? null,
		saveHandoffFile: args.saveHandoffFile ?? false,
		handoffDir: args.handoffDir ?? null,
		provider: args.provider ?? null,
		model: args.model ?? null,
		focusApp: args.focusApp ?? true,
	});
	if (!isT3LaunchResult(raw)) {
		throw new Error("Invalid response returned by launch_t3_handoff_cmd");
	}
	return raw;
}

export async function openT3Link(link: string): Promise<void> {
	try {
		await open(link);
	} catch {
		window.open(link, "_blank", "noopener,noreferrer");
	}
}
