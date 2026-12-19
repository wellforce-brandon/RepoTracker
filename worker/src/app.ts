import { Hono } from "hono";
import {
	handleListAttentionSnoozes,
	handleSnoozeAttention,
	handleUnsnoozeAttention,
} from "./attention_snooze";
import {
	handleCreateMcpToken,
	handleCreatePairingCode,
	handleExchangeStaticToken,
	handleGetAttentionConfig,
	handleListMcpTokens,
	handleListPairingCodes,
	handleRedeemPairingCode,
	handleRemoveMachine,
	handleRevokeMachineTokens,
	handleRevokeMcpToken,
	handleRevokePairingCode,
	handleSyncGitHubPrs,
	handleUpdateAttentionConfig,
	handleUpdateMachine,
} from "./enrollment_routes";
import { handleGetHandoff } from "./handoff";
import { handleGetConventionHealth } from "./health_score";
import { handleCompleteSnapshot, handleIngestRepos } from "./ingest";
import {
	handleCancelRemoteJob,
	handleClaimRemoteJob,
	handleCompleteRemoteJob,
	handleCreateRemoteJob,
	handleGetRemoteJob,
	handleHeartbeatRemoteJob,
	handleListRemoteJobs,
} from "./jobs_routes";
import { handleMcpRequest } from "./mcp";
import { handleGetPullSafety } from "./mcp_pull_safety";
import { handleListPins, handlePinRepos, handleUnpinRepos } from "./pins_routes";
import { handleListOverlaps, handleResolveOverlap } from "./plan_overlaps";
import { handleSetPlanTags } from "./plan_tags";
import {
	handleListTagProposals,
	handleListTags,
	handleResolveTagProposal,
} from "./plan_tags_proposals";
import { handleGetPlanDetail, handleListPlans } from "./plans";
import { handleGetPlanProgress, handleListOpenItems } from "./plans_progress";
import { handleListPrepStatus, handleUpdatePrepState } from "./prep_state";
import {
	handleGetAttentionChanges,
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

	app.post("/v1/auth/exchange", handleExchangeStaticToken);

	app.post("/v1/snapshots/:snapshot_id/repos", handleIngestRepos);
	app.post("/v1/snapshots/:snapshot_id/complete", handleCompleteSnapshot);

	app.get("/v1/machines", handleListMachines);
	app.patch("/v1/machines/:machine_id", handleUpdateMachine);
	app.post("/v1/machines/:machine_id/revoke", handleRevokeMachineTokens);
	app.delete("/v1/machines/:machine_id", handleRemoveMachine);
	app.post("/v1/machines/me/jobs/claim", handleClaimRemoteJob);
	app.post("/v1/machines/:machine_id/jobs", handleCreateRemoteJob);

	app.get("/v1/jobs", handleListRemoteJobs);
	app.get("/v1/jobs/:job_id", handleGetRemoteJob);
	app.post("/v1/jobs/:job_id/cancel", handleCancelRemoteJob);
	app.post("/v1/jobs/:job_id/heartbeat", handleHeartbeatRemoteJob);
	app.post("/v1/jobs/:job_id/complete", handleCompleteRemoteJob);

	app.post("/v1/pairing-codes", handleCreatePairingCode);
	app.get("/v1/pairing-codes", handleListPairingCodes);
	app.delete("/v1/pairing-codes/:code_id", handleRevokePairingCode);
	app.post("/v1/pairing-codes/redeem", handleRedeemPairingCode);

	app.get("/v1/mcp-tokens", handleListMcpTokens);
	app.post("/v1/mcp-tokens", handleCreateMcpToken);
	app.delete("/v1/mcp-tokens/:token_id", handleRevokeMcpToken);
	app.post("/v1/github/sync", handleSyncGitHubPrs);

	app.get("/v1/repos", handleListRepos);
	app.get("/v1/repos/*", handleGetRepo);
	app.get("/v1/attention", handleListAttention);
	app.get("/v1/attention/changes", handleGetAttentionChanges);
	app.get("/v1/attention/snoozes", handleListAttentionSnoozes);
	app.post("/v1/attention/snooze", handleSnoozeAttention);
	app.delete("/v1/attention/snooze", handleUnsnoozeAttention);
	app.get("/v1/attention/config", handleGetAttentionConfig);
	app.patch("/v1/attention/config", handleUpdateAttentionConfig);
	app.get("/v1/plans", handleListPlans);
	app.get("/v1/plans/detail", handleGetPlanDetail);
	app.get("/v1/plans/progress", handleGetPlanProgress);
	app.get("/v1/plans/open-items", handleListOpenItems);
	app.get("/v1/tags", handleListTags);
	app.get("/v1/tag-proposals", handleListTagProposals);
	app.post("/v1/tag-proposals/resolve", handleResolveTagProposal);
	app.post("/v1/plan-tags", handleSetPlanTags);
	app.get("/v1/overlaps", handleListOverlaps);
	app.post("/v1/overlaps/resolve", handleResolveOverlap);
	app.get("/v1/prep/status", handleListPrepStatus);
	app.post("/v1/prep/state", handleUpdatePrepState);
	app.get("/v1/health-score", handleGetConventionHealth);
	app.get("/v1/pull-safety", handleGetPullSafety);
	app.get("/v1/handoff", handleGetHandoff);
	app.get("/v1/history", handleGetHistory);

	app.get("/v1/pins", handleListPins);
	app.post("/v1/pins", handlePinRepos);
	app.delete("/v1/pins", handleUnpinRepos);

	app.all("/mcp", (c) => handleMcpRequest(c.req.raw, c.env));

	return app;
}
