import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import type { GroupedPlanItem } from "@/types/plans";
import { PlanViewerModal } from "./PlanViewerModal";
import { PlanVisualView } from "./PlanVisualView";

const SAMPLE_MD = [
	"# Feature Plan",
	"",
	"## Phase 1: Foundation",
	"Set up core types and storage.",
	"- [x] Create data model",
	"- [x] Write unit tests",
	"",
	"## Phase 2: Visual UI",
	"Build interactive visual modes.",
	"- [x] Add progress ring",
	"- [~] Wire pipeline view",
	"- [ ] Polish keyboard shortcuts",
	"",
	"## Deferred",
	"- [ ] Drag and drop editing",
].join("\n");

const noopReviewActions: PlanReviewActions = {
	openingApp: false,
	launchingT3: false,
	notice: null,
	error: null,
	threadLink: null,
	copiedPrompt: false,
	openInDefaultApp: async () => {},
	reviewInT3: async () => {},
	copyReviewPrompt: async () => {},
};

const sampleGroup: GroupedPlanItem = {
	groupKey: "github.com/org/app::tasks/plan.md",
	repoKey: "github.com/org/app",
	repoName: "app",
	path: "tasks/plan.md",
	title: "Feature Plan",
	pinned: false,
	isHandoff: false,
	openTasks: 2,
	doneTasks: 3,
	partialTasks: 1,
	modifiedAt: 1700000500,
	hasUncommitted: false,
	allUncommitted: false,
	countsDiffer: false,
	primaryMachineId: "pendragon",
	machines: [],
	status: "active",
	statusSource: "frontmatter",
	statusConfidence: 1,
	frontmatterStatus: "active",
	sourceBranch: "main",
	sourceWorktree: null,
	familySlug: "plan",
	familyMembers: [],
	plansTruncated: false,
	phaseCount: 2,
	completedPhases: 1,
	percentDone: 60,
	currentPhase: null,
	evidenceBadge: null,
	evaluatedPhases: [],
	tags: [],
	tagSource: "none",
	needsReview: false,
	openTaskItems: [],
};

describe("PlanVisualView", () => {
	it("renders Timeline layout with completed items visibly marked with strikethrough", () => {
		const html = renderToStaticMarkup(
			<PlanVisualView
				content={SAMPLE_MD}
				evaluatedPhases={[]}
				layout="timeline"
				boardGrouping="phase"
				onChangeLayout={() => {}}
				onChangeBoardGrouping={() => {}}
				onJumpToHeading={() => {}}
				onSwitchToRendered={() => {}}
			/>,
		);
		expect(html).toContain("Phase 1: Foundation");
		expect(html).toContain("Phase 2: Visual UI");
		expect(html).toContain("Create data model");
		expect(html).toContain("line-through");
		expect(html).toContain("Wire pipeline view");
		expect(html).toContain("Open only");
	});

	it("renders Pipeline, Board (Phase and Task groupings), and Focus layouts", () => {
		const pipelineHtml = renderToStaticMarkup(
			<PlanVisualView
				content={SAMPLE_MD}
				evaluatedPhases={[]}
				layout="pipeline"
				boardGrouping="phase"
				onChangeLayout={() => {}}
				onChangeBoardGrouping={() => {}}
				onJumpToHeading={() => {}}
				onSwitchToRendered={() => {}}
			/>,
		);
		expect(pipelineHtml).toContain("Phase 1");
		expect(pipelineHtml).toContain("Phase 2");
		expect(pipelineHtml).toContain("View in Markdown");

		const boardPhaseHtml = renderToStaticMarkup(
			<PlanVisualView
				content={SAMPLE_MD}
				evaluatedPhases={[]}
				layout="board"
				boardGrouping="phase"
				onChangeLayout={() => {}}
				onChangeBoardGrouping={() => {}}
				onJumpToHeading={() => {}}
				onSwitchToRendered={() => {}}
			/>,
		);
		expect(boardPhaseHtml).toContain("By Phase");
		expect(boardPhaseHtml).toContain("By Step");
		expect(boardPhaseHtml).toContain("By Task");
		expect(boardPhaseHtml).toContain("In Progress");
		expect(boardPhaseHtml).toContain("Completed");
		expect(boardPhaseHtml).toContain("Deferred");

		const boardTaskHtml = renderToStaticMarkup(
			<PlanVisualView
				content={SAMPLE_MD}
				evaluatedPhases={[]}
				layout="board"
				boardGrouping="task"
				onChangeLayout={() => {}}
				onChangeBoardGrouping={() => {}}
				onJumpToHeading={() => {}}
				onSwitchToRendered={() => {}}
			/>,
		);
		expect(boardTaskHtml).toContain("Create data model");
		expect(boardTaskHtml).toContain("Polish keyboard shortcuts");

		const focusHtml = renderToStaticMarkup(
			<PlanVisualView
				content={SAMPLE_MD}
				evaluatedPhases={[]}
				layout="focus"
				boardGrouping="phase"
				onChangeLayout={() => {}}
				onChangeBoardGrouping={() => {}}
				onJumpToHeading={() => {}}
				onSwitchToRendered={() => {}}
			/>,
		);
		expect(focusHtml).toContain("Overall Progress");
		expect(focusHtml).toContain("Current Focus");
		expect(focusHtml).toContain("Completed Phases");
	});

	it("renders prose-only empty state with heading outline and switch button", () => {
		const html = renderToStaticMarkup(
			<PlanVisualView
				content={"# Design Notes\n\n## Rationale\n\nJust plain text."}
				evaluatedPhases={[]}
				layout="timeline"
				boardGrouping="phase"
				onChangeLayout={() => {}}
				onChangeBoardGrouping={() => {}}
				onJumpToHeading={() => {}}
				onSwitchToRendered={() => {}}
			/>,
		);
		expect(html).toContain("No phases or task checklists found");
		expect(html).toContain("Rationale");
		expect(html).toContain("Switch to Rendered Markdown");
	});

	it("renders PlanViewerModal in Visual mode for remote read-only plan copies", () => {
		const remoteState: RemotePlanFetchState = {
			viewerCopy: {
				meta: {
					machine_id: "pendragon",
					machine_name: "Pendragon",
					repo_key: sampleGroup.repoKey,
					repo_name: sampleGroup.repoName,
					rel_path: sampleGroup.path,
					saved_path: "C:\\Cache\\pendragon\\app\\tasks\\plan.md",
					source_kind: "remote_job",
					fetched_at: Math.floor(Date.now() / 1000) - 10,
					remote_modified_at: 1700000500,
					size_bytes: SAMPLE_MD.length,
					truncated: false,
				},
				content: SAMPLE_MD,
			},
			savedCopy: null,
			isSavedLocally: false,
			isStale: false,
			busy: false,
			busyAction: null,
			statusText: null,
			notice: null,
			error: null,
			openingApp: false,
			revealingFolder: false,
			selectedMachineId: "pendragon",
			selectedMachineName: "Pendragon",
			hostOptions: [],
			canUseGitHubFastPath: false,
			setSelectedMachineId: () => {},
			fetchAndView: async () => {},
			saveLocally: async () => {},
			refreshCopy: async () => {},
			openSavedInApp: async () => {},
			revealInFolder: async () => {},
			cancelFetch: async () => {},
		};

		const html = renderToStaticMarkup(
			<PlanViewerModal
				open={true}
				group={sampleGroup}
				planRootPath={null}
				canWriteLocal={false}
				reviewActions={noopReviewActions}
				remoteFetch={remoteState}
				initialViewMode="visual"
				onClose={() => {}}
				onRequestStatusUpdate={() => {}}
			/>,
		);
		expect(html).toContain("Read-only copy from");
		expect(html).toContain("Timeline");
		expect(html).toContain("Pipeline");
		expect(html).toContain("Phase 1: Foundation");
		expect(html).not.toContain("Mark Done");
		expect(html).not.toContain("Review in T3 Code");
	});
});
