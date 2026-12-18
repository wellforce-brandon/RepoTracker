import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ToolRefusalError } from "./mcp_queries_overview";

export const optString = () => z.string().nullable().optional();
export const optBool = () =>
	z
		.union([
			z.boolean(),
			z.literal("true"),
			z.literal("false"),
			z.literal("null"),
			z.literal(""),
			z.null(),
		])
		.optional();
export const optInt = () => z.union([z.number(), z.string(), z.null()]).optional();

export function normStr(value: unknown): string | undefined {
	if (value === null || value === undefined) return undefined;
	const s = String(value).trim();
	if (s === "" || s === "null" || s === "undefined") return undefined;
	return s;
}

export function normBool(value: unknown): boolean | undefined {
	if (value === true || value === "true") return true;
	if (value === false || value === "false") return false;
	return undefined;
}

export function normInt(value: unknown, fallback: number, min: number, max: number): number {
	const str = normStr(value);
	if (str === undefined) return fallback;
	const n = Number(str);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, Math.trunc(n)));
}

export function normOptionalInt(value: unknown): number | undefined {
	const str = normStr(value);
	if (str === undefined) return undefined;
	const n = Number(str);
	return Number.isFinite(n) ? Math.trunc(n) : undefined;
}

export function toolOk(data: unknown): CallToolResult {
	return {
		content: [{ type: "text", text: JSON.stringify(data) }],
	};
}

export function toolRefusal(code: string, message: string, hint?: string): CallToolResult {
	return {
		isError: true,
		content: [{ type: "text", text: JSON.stringify({ error: code, message, hint }) }],
	};
}

export async function wrapTool(run: () => Promise<unknown>): Promise<CallToolResult> {
	try {
		return toolOk(await run());
	} catch (err) {
		if (err instanceof ToolRefusalError) {
			return toolRefusal(err.code, err.message, err.hint);
		}
		console.error("mcp_tool_error", err instanceof Error ? err.name : typeof err);
		return toolRefusal(
			"internal",
			"Could not complete this tool call.",
			"Retry once; if the issue persists check Worker logs.",
		);
	}
}

export const READ_ONLY_ANNOTATIONS = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
} as const;

export const WRITE_ANNOTATIONS = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: false,
} as const;

export const DESTRUCTIVE_ANNOTATIONS = {
	readOnlyHint: false,
	destructiveHint: true,
	idempotentHint: true,
	openWorldHint: false,
} as const;
