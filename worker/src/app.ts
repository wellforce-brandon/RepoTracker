import { Hono } from "hono";
import { handleCompleteSnapshot, handleIngestRepos } from "./ingest";
import { handleMcpRequest } from "./mcp";
import {
	handleGetHistory,
	handleGetRepo,
	handleListAttention,
	handleListMachines,
	handleListRepos,
} from "./read_api";
import type { Env } from "./types";

export function createApp(): Hono<{ Bindings: Env }> {
	const app = new Hono<{ Bindings: Env }>();

	app.get("/health", (c) => c.json({ ok: true, service: "repotracker-worker" }));

	app.post("/v1/snapshots/:snapshot_id/repos", handleIngestRepos);
	app.post("/v1/snapshots/:snapshot_id/complete", handleCompleteSnapshot);

	app.get("/v1/machines", handleListMachines);
	app.get("/v1/repos", handleListRepos);
	app.get("/v1/repos/*", handleGetRepo);
	app.get("/v1/attention", handleListAttention);
	app.get("/v1/history", handleGetHistory);

	app.all("/mcp", (c) => handleMcpRequest(c.req.raw, c.env));

	return app;
}
