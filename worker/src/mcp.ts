import {
	createMcpHandler,
	hostHeaderValidationResponse,
	isLegacyRequest,
	originValidationResponse,
	WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { authenticateMcp } from "./auth";
import { createRepoTrackerMcpServer } from "./mcp_tools";
import type { Env } from "./types";

function parseAllowedHostnames(raw?: string): string[] {
	if (!raw) return [];
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}

export async function handleMcpRequest(req: Request, env: Env): Promise<Response> {
	const auth = await authenticateMcp(req, env);
	if (!auth) {
		return Response.json({ error: "Unauthorized" }, { status: 401 });
	}

	const allowedHosts = parseAllowedHostnames(env.ALLOWED_HOSTNAMES);
	if (allowedHosts.length > 0) {
		const hostRejected = hostHeaderValidationResponse(req, allowedHosts);
		if (hostRejected) return hostRejected;
	}

	// Agent-only server: disallow browser Origin requests
	const originRejected = originValidationResponse(req, []);
	if (originRejected) return originRejected;

	if (req.method !== "POST") {
		return Response.json(
			{
				jsonrpc: "2.0",
				error: { code: -32000, message: "Method not allowed." },
				id: null,
			},
			{ status: 405 },
		);
	}

	if (await isLegacyRequest(req)) {
		const server = createRepoTrackerMcpServer(env, auth.scope);
		const transport = new WebStandardStreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
			enableJsonResponse: true,
		});
		await server.connect(transport);
		return transport.handleRequest(req);
	}

	const modernHandler = createMcpHandler(() => createRepoTrackerMcpServer(env, auth.scope), {
		legacy: "reject",
		maxSubscriptions: 0,
	});
	return modernHandler.fetch(req);
}
