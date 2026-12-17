import { createApp } from "./app";
import { runScheduled } from "./cron";
import type { Env } from "./types";

const app = createApp();

export default {
	fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
		return app.fetch(request, env, ctx);
	},
	scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): void {
		ctx.waitUntil(runScheduled(env));
	},
};
