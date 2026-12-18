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
	accept_jobs_from?: "any" | "mcp_only" | string[];
}

export interface McpTokenSummary {
	token_id: string;
	label: string;
	scope: "read" | "write";
	created_at: number;
	last_used_at: number | null;
	revoked_at: number | null;
	active: boolean;
}

export interface McpTokenCreated {
	token_id: string;
	token: string;
	label: string;
	scope: "read" | "write";
	created_at: number;
}

export interface McpTokensListResponse {
	tokens: McpTokenSummary[];
	server_time: number;
}

export interface RevokeMcpTokenResponse {
	revoked: boolean;
	token_id: string;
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

export function isMcpTokenSummary(value: unknown): value is McpTokenSummary {
	if (!isRecord(value)) return false;
	return (
		isString(value.token_id) &&
		isString(value.label) &&
		(value.scope === "read" || value.scope === "write") &&
		isFiniteNumber(value.created_at) &&
		isNullableNumber(value.last_used_at) &&
		isNullableNumber(value.revoked_at) &&
		isBoolean(value.active)
	);
}

export function isMcpTokenCreated(value: unknown): value is McpTokenCreated {
	if (!isRecord(value)) return false;
	return (
		isString(value.token_id) &&
		isString(value.token) &&
		isString(value.label) &&
		(value.scope === "read" || value.scope === "write") &&
		isFiniteNumber(value.created_at)
	);
}

export function isMcpTokensListResponse(value: unknown): value is McpTokensListResponse {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.tokens) &&
		value.tokens.every(isMcpTokenSummary) &&
		isFiniteNumber(value.server_time)
	);
}

export function isRevokeMcpTokenResponse(value: unknown): value is RevokeMcpTokenResponse {
	if (!isRecord(value)) return false;
	return isBoolean(value.revoked) && isString(value.token_id);
}
