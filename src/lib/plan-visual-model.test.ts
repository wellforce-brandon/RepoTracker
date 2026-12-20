import { describe, expect, it } from "vitest";
import {
	buildVisualPlanModel,
	parsePlanBoardGrouping,
	parsePlanViewerMode,
	parsePlanVisualLayout,
} from "@/lib/plan-visual-model";
import type { WorkerEvaluatedPhase } from "@/types/cleanup";

describe("plan-visual-model", () => {
	it("validates viewer mode, visual layout, and board grouping defaults", () => {
		expect(parsePlanViewerMode(null)).toBe("rendered");
		expect(parsePlanViewerMode("bogus")).toBe("rendered");
		expect(parsePlanViewerMode("visual")).toBe("visual");

		expect(parsePlanVisualLayout(undefined)).toBe("timeline");
		expect(parsePlanVisualLayout("pipeline")).toBe("pipeline");

		expect(parsePlanBoardGrouping(null)).toBe("phase");
		expect(parsePlanBoardGrouping("step")).toBe("step");
		expect(parsePlanBoardGrouping("task")).toBe("task");
	});

	it("parses Phase/Step keywords, nested sub-steps, deferred headings, and status tables", () => {
		const md = [
			"# Launch Plan",
			"",
			"## Phase 1: Foundation",
			"Core data structures and migrations.",
			"- [x] Create schema",
			"- [x] Add indexes",
			"",
			"### Step 1.1: Validation",
			"- [x] Add type guards",
			"",
			"## Phase 2: Core UI",
			"- [x] Build toolbar",
			"- [~] Wire layout switcher",
			"- [ ] Add keyboard navigation",
			"",
			"## Deferred",
			"- [ ] Drag and drop",
		].join("\n");

		const model = buildVisualPlanModel(md, []);
		expect(model.sourceMode).toBe("markdown_keywords");
		expect(model.hasStructuredPhases).toBe(true);
		expect(model.stages.length).toBe(3);
		expect(model.stages[0]?.status).toBe("complete");
		expect(model.stages[0]?.children.length).toBe(1);
		expect(model.stages[0]?.children[0]?.label).toBe("Step 1.1");
		expect(model.stages[1]?.status).toBe("in_progress");
		expect(model.currentFocusStage?.label).toBe("Phase 2");
		expect(model.deferredStages.length).toBe(1);
		expect(model.totalComplete).toBe(4);
		expect(model.totalInProgress).toBe(1);
		expect(model.totalIncomplete).toBe(1);
	});

	it("merges evaluatedPhases repo evidence and likely_done_hint onto Markdown sections", () => {
		const md = [
			"## Phase 1: Backend",
			"- [x] Implement endpoint",
			"## Phase 2: Frontend",
			"- [ ] Build PlanVisualView.tsx",
		].join("\n");

		const evaluated: WorkerEvaluatedPhase[] = [
			{
				id: "p1",
				label: "Phase 1",
				title: "Phase 1: Backend",
				keyword: "phase",
				number: "1",
				level: 2,
				parent_id: null,
				status: "complete",
				source: "pr",
				confidence: 0.95,
				complete_count: 1,
				countable_count: 1,
				deferred_count: 0,
				ignored_count: 0,
				percent_done: 100,
				evidence_note: "Merged PR #42",
				items: [
					{ text: "Implement endpoint", status: "complete", source: "checkbox", confidence: 1 },
				],
			},
			{
				id: "p2",
				label: "Phase 2",
				title: "Phase 2: Frontend",
				keyword: "phase",
				number: "2",
				level: 2,
				parent_id: null,
				status: "incomplete",
				source: "checkbox",
				confidence: 0.8,
				complete_count: 0,
				countable_count: 1,
				deferred_count: 0,
				ignored_count: 0,
				percent_done: 0,
				items: [
					{
						text: "Build PlanVisualView.tsx",
						status: "incomplete",
						source: "checkbox",
						confidence: 0.8,
						likely_done_hint: true,
					},
				],
			},
		];

		const model = buildVisualPlanModel(md, evaluated);
		expect(model.sourceMode).toBe("evaluated");
		expect(model.stages[0]?.evidenceSource).toBe("pr");
		expect(model.stages[0]?.evidenceNote).toBe("Merged PR #42");
		expect(model.stages[0]?.anchorId).toBe("md-phase-1-backend");
		expect(model.stages[1]?.tasks[0]?.likelyDoneHint).toBe(true);
	});

	it("falls back to Markdown headings when no phase keywords exist, and handles prose-only docs", () => {
		const fallbackMd = [
			"## Setup",
			"- [x] Install deps",
			"## Verification",
			"- [ ] Run tests",
		].join("\n");
		const fallback = buildVisualPlanModel(fallbackMd, []);
		expect(fallback.sourceMode).toBe("markdown_fallback");
		expect(fallback.stages.length).toBe(2);
		expect(fallback.overallPercent).toBe(50);

		const proseMd = "# Architecture Notes\n\n## Overview\n\nJust narrative text here.\n";
		const empty = buildVisualPlanModel(proseMd, []);
		expect(empty.sourceMode).toBe("empty");
		expect(empty.hasStructuredPhases).toBe(false);
		expect(empty.outlineHeadings.map((h) => h.text)).toEqual(["Architecture Notes", "Overview"]);
	});
});
