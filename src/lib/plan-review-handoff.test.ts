import { describe, expect, it } from "vitest";
import type { GroupedPlanItem } from "@/types/plans";
import { buildPlanAuditPrompt, buildPlanAuditTitle } from "./plan-review-handoff";

const sampleGroup: GroupedPlanItem = {
	groupKey: "vigilis::tasks/2026-09-24-crm-pivot-reports-plan.md",
	repoKey: "github.com/org/vigilis",
	repoName: "vigilis",
	path: "tasks/2026-09-24-crm-pivot-reports-plan.md",
	title: "CRM Reports (#1065) implementation plan",
	pinned: false,
	isHandoff: false,
	openTasks: 17,
	doneTasks: 7,
	partialTasks: 0,
	modifiedAt: 1790000000,
	hasUncommitted: false,
	allUncommitted: false,
	countsDiffer: false,
	primaryMachineId: "colt-shine",
	machines: [],
	status: "stale",
	statusSource: "age",
	statusConfidence: 0.65,
	frontmatterStatus: null,
	sourceBranch: null,
	sourceWorktree: null,
	familySlug: "crm-pivot-reports",
	familyMembers: [],
	plansTruncated: false,
	phaseCount: 0,
	completedPhases: 0,
	percentDone: null,
	currentPhase: null,
	evidenceBadge: null,
	evaluatedPhases: [],
	tags: ["reports", "crm"],
	tagSource: "keyword",
	needsReview: true,
	openTaskItems: ["Add CSV export endpoint", "Wire pivot filter state"],
};

describe("plan-review-handoff", () => {
	it("builds a concise T3 thread title", () => {
		expect(buildPlanAuditTitle(sampleGroup)).toBe(
			"Audit plan: CRM Reports (#1065) implementation plan",
		);
	});

	it("builds an audit prompt containing path, status, counts, and open items", () => {
		const prompt = buildPlanAuditPrompt(sampleGroup);
		expect(prompt).toContain("`tasks/2026-09-24-crm-pivot-reports-plan.md`");
		expect(prompt).toContain("`vigilis`");
		expect(prompt).toContain("stale (source: age, confidence: 65%)");
		expect(prompt).toContain("7/24 done (17 open)");
		expect(prompt).toContain("- [ ] Add CSV export endpoint");
		expect(prompt).toContain("Recommend exact updates to YAML frontmatter");
	});
});
