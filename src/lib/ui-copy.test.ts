import { describe, expect, it } from "vitest";
import type { ExperienceMode } from "@/hooks/useExperienceMode";
import type { SyncStatus } from "@/hooks/useRepos";
import type { PlanStatus } from "@/types/cleanup";
import { PULL_REVIEW_BUCKET_ORDER } from "@/types/pull-review";
import {
	getAttentionKindCopy,
	getChromeCopy,
	getPlanStatusCopy,
	getPullBucketCopy,
	getSyncStatusCopy,
	getWorkspaceCopy,
	type WorkspaceId,
} from "./ui-copy";

const MODES: readonly ExperienceMode[] = ["everyday", "advanced"];
const WORKSPACES: readonly WorkspaceId[] = [
	"home",
	"dashboard",
	"pull-review",
	"plans",
	"radar",
	"machines",
	"settings",
];
const SYNC_STATUSES: readonly SyncStatus[] = [
	"synced",
	"ahead",
	"behind",
	"diverged",
	"local_only",
	"remote_only",
	"unknown",
];
const ATTENTION_KINDS = [
	"unpushed_work",
	"dirty_default_branch",
	"old_stash",
	"idle_worktree",
	"far_behind",
	"loose_plan_files",
	"pr_waiting",
	"stale_machine",
	"github_sync_missing",
] as const;
const PLAN_STATUSES: readonly PlanStatus[] = [
	"active",
	"done",
	"dropped",
	"parked",
	"superseded",
	"stale",
	"reference",
	"unknown",
];

describe("ui-copy dictionary", () => {
	it("provides complete non-empty workspace copy for every workspace in both modes", () => {
		for (const mode of MODES) {
			for (const ws of WORKSPACES) {
				const entry = getWorkspaceCopy(ws, mode);
				expect(entry.tabLabel.trim().length).toBeGreaterThan(0);
				expect(entry.title.trim().length).toBeGreaterThan(0);
				expect(entry.subtitle.trim().length).toBeGreaterThan(0);
				expect(entry.helpTitle.trim().length).toBeGreaterThan(0);
				expect(entry.helpBody.trim().length).toBeGreaterThan(0);
				expect(entry.helpBullets.length).toBeGreaterThan(0);
			}
		}

		expect(getWorkspaceCopy("dashboard", "everyday").tabLabel).toBe("Projects");
		expect(getWorkspaceCopy("dashboard", "advanced").tabLabel).toBe("Repos");
		expect(getWorkspaceCopy("pull-review", "everyday").tabLabel).toBe("Updates");
		expect(getWorkspaceCopy("pull-review", "advanced").tabLabel).toBe("Pull Review");
		expect(getWorkspaceCopy("radar", "everyday").tabLabel).toBe("Attention");
		expect(getWorkspaceCopy("machines", "everyday").tabLabel).toBe("Computers");
	});

	it("translates sync statuses cleanly between Everyday and Advanced modes", () => {
		for (const mode of MODES) {
			for (const status of SYNC_STATUSES) {
				const copy = getSyncStatusCopy(status, 2, 3, mode);
				expect(copy.label.trim().length).toBeGreaterThan(0);
				expect(copy.description.trim().length).toBeGreaterThan(0);
				expect(copy.technicalLabel.trim().length).toBeGreaterThan(0);
			}
		}

		expect(getSyncStatusCopy("behind", 0, 2, "everyday").label).toBe("2 updates ready");
		expect(getSyncStatusCopy("behind", 0, 2, "advanced").label).toBe("2 behind");
		expect(getSyncStatusCopy("ahead", 1, 0, "everyday").label).toBe("1 not backed up");
		expect(getSyncStatusCopy("diverged", 1, 1, "everyday").label).toBe("Needs Merge");
		expect(getSyncStatusCopy("diverged", 1, 1, "advanced").label).toBe("Diverged");
	});

	it("translates pull review buckets cleanly in both modes", () => {
		for (const mode of MODES) {
			for (const bucket of PULL_REVIEW_BUCKET_ORDER) {
				const copy = getPullBucketCopy(bucket, mode);
				expect(copy.label.trim().length).toBeGreaterThan(0);
				expect(copy.shortLabel.trim().length).toBeGreaterThan(0);
				expect(copy.description.trim().length).toBeGreaterThan(0);
				expect(copy.technicalLabel.trim().length).toBeGreaterThan(0);
			}
		}

		expect(getPullBucketCopy("safe_fast_forward", "everyday").label).toBe("Safe to Update");
		expect(getPullBucketCopy("needs_stash", "everyday").label).toBe("Save Local Edits First");
		expect(getPullBucketCopy("blocked", "everyday").label).toBe("Has Conflicts");
		expect(getPullBucketCopy("safe_fast_forward", "advanced").label).toBe("Safe to Fast-Forward");
	});

	it("translates attention kinds and falls back safely on unknown kinds", () => {
		for (const mode of MODES) {
			for (const kind of ATTENTION_KINDS) {
				const copy = getAttentionKindCopy(kind, mode);
				expect(copy.label.trim().length).toBeGreaterThan(0);
				expect(copy.description.trim().length).toBeGreaterThan(0);
			}
		}

		expect(getAttentionKindCopy("unpushed_work", "everyday").label).toBe("Not Backed Up");
		expect(getAttentionKindCopy("unpushed_work", "advanced").label).toBe("Unpushed");
		expect(getAttentionKindCopy("custom_future_kind", "everyday").label).toBe("custom_future_kind");
	});

	it("formats plan status and parser source copy for both modes", () => {
		for (const mode of MODES) {
			for (const status of PLAN_STATUSES) {
				const copy = getPlanStatusCopy(status, "checkboxes", 0.75, mode);
				expect(copy.label.trim().length).toBeGreaterThan(0);
				expect(copy.detail.trim().length).toBeGreaterThan(0);
				expect(copy.tooltip.trim().length).toBeGreaterThan(0);
			}
		}

		const everyday = getPlanStatusCopy("active", "checkboxes", 0.75, "everyday");
		expect(everyday.label).toBe("Active");
		expect(everyday.detail).toBe("auto-detected from checklist");

		const advanced = getPlanStatusCopy("active", "checkboxes", 0.75, "advanced");
		expect(advanced.label).toBe("active");
		expect(advanced.detail).toBe("checkboxes, 75%");
	});

	it("provides chrome copy for both modes", () => {
		expect(getChromeCopy("everyday").detailsToggleLabel).toBe("Details");
		expect(getChromeCopy("advanced").detailsToggleLabel).toBe("Inspector");
	});
});
