export interface PairingCodeCreated {
	code_id: string;
	code: string;
	code_hint: string;
	suggested_machine_id: string | null;
	suggested_display_name: string | null;
	created_at: number;
	expires_at: number;
	expires_in_secs: number;
}

export interface PairingCodeSummary {
	code_id: string;
	code_hint: string;
	suggested_machine_id: string | null;
	suggested_display_name: string | null;
	created_by: string;
	created_at: number;
	expires_at: number;
	used_at: number | null;
	used_by_machine_id: string | null;
	status: string;
}

export interface PairingCodesResponse {
	pairing_codes: PairingCodeSummary[];
	server_time: number;
}

export interface RevokePairingResponse {
	revoked: boolean;
	code_id: string;
}

export interface UpdateMachineResponse {
	machine_id: string;
	display_name: string;
	scan_interval_secs: number;
}

export interface RevokeMachineResponse {
	machine_id: string;
	revoked_count: number;
	has_static_env_token: boolean;
	note: string | null;
}

export interface RemoveMachineResponse {
	machine_id: string;
	removed: boolean;
	deleted_snapshots: number;
	revoked_tokens: number;
	has_static_env_token: boolean;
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

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
	return value === null || isFiniteNumber(value);
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

export function isPairingCodeCreated(value: unknown): value is PairingCodeCreated {
	if (!isRecord(value)) return false;
	return (
		isString(value.code_id) &&
		isString(value.code) &&
		isString(value.code_hint) &&
		(value.suggested_machine_id === undefined || isNullableString(value.suggested_machine_id)) &&
		(value.suggested_display_name === undefined ||
			isNullableString(value.suggested_display_name)) &&
		isFiniteNumber(value.created_at) &&
		isFiniteNumber(value.expires_at) &&
		isFiniteNumber(value.expires_in_secs)
	);
}

export function isPairingCodeSummary(value: unknown): value is PairingCodeSummary {
	if (!isRecord(value)) return false;
	return (
		isString(value.code_id) &&
		isString(value.code_hint) &&
		(value.suggested_machine_id === undefined || isNullableString(value.suggested_machine_id)) &&
		(value.suggested_display_name === undefined ||
			isNullableString(value.suggested_display_name)) &&
		isString(value.created_by) &&
		isFiniteNumber(value.created_at) &&
		isFiniteNumber(value.expires_at) &&
		(value.used_at === undefined || isNullableNumber(value.used_at)) &&
		(value.used_by_machine_id === undefined || isNullableString(value.used_by_machine_id)) &&
		isString(value.status)
	);
}

export function isPairingCodesResponse(value: unknown): value is PairingCodesResponse {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.pairing_codes) &&
		value.pairing_codes.every(isPairingCodeSummary) &&
		isFiniteNumber(value.server_time)
	);
}

export function isRevokePairingResponse(value: unknown): value is RevokePairingResponse {
	if (!isRecord(value)) return false;
	return isBoolean(value.revoked) && isString(value.code_id);
}

export function isUpdateMachineResponse(value: unknown): value is UpdateMachineResponse {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isString(value.display_name) &&
		isFiniteNumber(value.scan_interval_secs)
	);
}

export function isRevokeMachineResponse(value: unknown): value is RevokeMachineResponse {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isFiniteNumber(value.revoked_count) &&
		isBoolean(value.has_static_env_token) &&
		(value.note === undefined || isNullableString(value.note))
	);
}

export function isRemoveMachineResponse(value: unknown): value is RemoveMachineResponse {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isBoolean(value.removed) &&
		isFiniteNumber(value.deleted_snapshots) &&
		isFiniteNumber(value.revoked_tokens) &&
		isBoolean(value.has_static_env_token)
	);
}
