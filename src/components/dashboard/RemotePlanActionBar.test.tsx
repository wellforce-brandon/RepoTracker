import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExperienceModeProvider } from "@/hooks/useExperienceMode";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import type { GroupedPlanItem } from "@/types/plans";
import { PlanReviewActionBar } from "./PlanReviewActionBar";
import { PlanViewerModal } from "./PlanViewerModal";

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
	groupKey: "github.com/org/caravail::tasks/2026-12-08-caravail-app-plan.md",
	repoKey: "github.com/org/caravail",
	repoName: "caravail",
	path: "tasks/2026-12-08-caravail-app-plan.md",
	title: "Plan: Caravail v1",
	pinned: false,
	isHandoff: false,
	openTasks: 4,
	doneTasks: 2,
	partialTasks: 0,
	modifiedAt: 1700000500,
	hasUncommitted: false,
	allUncommitted: false,
	countsDiffer: false,
	primaryMachineId: "pendragon",
	machines: [
		{
			machineId: "pendragon",
			displayName: "Pendragon",
			openTasks: 4,
			doneTasks: 2,
			modifiedAt: 1700000500,
			committed: true,
			title: "Plan: Caravail v1",
		},
	],
	status: "active",
	statusSource: "frontmatter",
	statusConfidence: 1,
	frontmatterStatus: "active",
	sourceBranch: "main",
	sourceWorktree: null,
	familySlug: "caravail-app",
	familyMembers: [],
	plansTruncated: false,
	phaseCount: 0,
	completedPhases: 0,
	percentDone: null,
	currentPhase: null,
	evidenceBadge: null,
	evaluatedPhases: [],
	tags: [],
	tagSource: "none",
	needsReview: false,
	openTaskItems: [],
};

function makeRemoteState(overrides: Partial<RemotePlanFetchState> = {}): RemotePlanFetchState {
	return {
		viewerCopy: null,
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
		hostOptions: [
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				modifiedAt: 1700000500,
				committed: true,
				openTasks: 4,
				doneTasks: 2,
				agentOnline: true,
				allowRemoteActions: true,
			},
		],
		canUseGitHubFastPath: true,
		setSelectedMachineId: () => {},
		fetchAndView: async () => {},
		saveLocally: async () => {},
		refreshCopy: async () => {},
		openSavedInApp: async () => {},
		revealInFolder: async () => {},
		cancelFetch: async () => {},
		...overrides,
	};
}

describe("Remote plan UI components", () => {
	it("renders View Plan and Save Locally for unsaved remote plans", () => {
		const html = renderToStaticMarkup(
			<PlanReviewActionBar
				canOpenLocal={false}
				reviewActions={noopReviewActions}
				remoteFetch={makeRemoteState()}
				onOpenViewer={() => {}}
			/>,
		);
		expect(html).toContain("View Plan");
		expect(html).toContain("Save Locally");
		expect(html).not.toContain("Clone locally to view");
		expect(html).not.toContain("Review in T3 Code");
	});

	it("renders Open in App, Refresh, Folder, and stale badge when saved copy is older", () => {
		const savedCopy = {
			meta: {
				machine_id: "pendragon",
				machine_name: "Pendragon",
				repo_key: sampleGroup.repoKey,
				repo_name: sampleGroup.repoName,
				rel_path: sampleGroup.path,
				saved_path: "C:\\Files\\pendragon\\caravail\\tasks\\2026-12-08-caravail-app-plan.md",
				source_kind: "remote_job",
				fetched_at: 1700000100,
				remote_modified_at: 1700000000,
				size_bytes: 40,
				truncated: false,
			},
			content: "# Plan: Caravail v1\n",
		};
		const html = renderToStaticMarkup(
			<PlanReviewActionBar
				canOpenLocal={false}
				reviewActions={noopReviewActions}
				remoteFetch={makeRemoteState({
					savedCopy,
					viewerCopy: savedCopy,
					isSavedLocally: true,
					isStale: true,
				})}
				onOpenViewer={() => {}}
			/>,
		);
		expect(html).toContain("Open in App");
		expect(html).toContain("Saved copy (Pendragon)");
		expect(html).toContain("Newer on remote");
		expect(html).toContain("Refresh");
		expect(html).toContain("Folder");
	});

	it("renders PlanViewerModal in read-only mode for remote copies without local write buttons", () => {
		const viewerCopy = {
			meta: {
				machine_id: "pendragon",
				machine_name: "Pendragon",
				repo_key: sampleGroup.repoKey,
				repo_name: sampleGroup.repoName,
				rel_path: sampleGroup.path,
				saved_path: "C:\\Cache\\pendragon\\caravail\\tasks\\2026-12-08-caravail-app-plan.md",
				source_kind: "github_api",
				fetched_at: Math.floor(Date.now() / 1000) - 30,
				remote_modified_at: 1700000500,
				size_bytes: 50,
				truncated: false,
			},
			content: "# Caravail v1\n\nShip remote plan preview.",
		};
		const html = renderToStaticMarkup(
			<PlanViewerModal
				open={true}
				group={sampleGroup}
				planRootPath={null}
				canWriteLocal={false}
				reviewActions={noopReviewActions}
				remoteFetch={makeRemoteState({ viewerCopy })}
				onClose={() => {}}
				onRequestStatusUpdate={() => {}}
			/>,
		);
		expect(html).toContain("Read-only copy from");
		expect(html).toContain("GitHub (Pendragon)");
		expect(html).toContain("Save Locally");
		expect(html).toContain("Refresh from Remote");
		expect(html).toContain("Live from Pendragon");
		expect(html).toContain("Ship remote plan preview.");
		expect(html).not.toContain("Mark Done");
		expect(html).not.toContain("Superseded");
		expect(html).not.toContain("Archive");
		expect(html).not.toContain("Delete");
		expect(html).not.toContain("Review in T3 Code");
	});

	it("renders PlanViewerModal local status and cleanup actions when canWriteLocal is true", () => {
		const everydayHtml = renderToStaticMarkup(
			<ExperienceModeProvider initialMode="everyday">
				<PlanViewerModal
					open={true}
					group={sampleGroup}
					planRootPath="/home/brandon/Repos/caravail"
					canWriteLocal={true}
					reviewActions={noopReviewActions}
					onClose={() => {}}
					onRequestStatusUpdate={() => {}}
					onRequestCleanup={() => {}}
				/>
			</ExperienceModeProvider>,
		);
		expect(everydayHtml).toContain("Mark Done");
		expect(everydayHtml).toContain("Replaced");
		expect(everydayHtml).toContain("Pause");
		expect(everydayHtml).toContain("Drop");
		expect(everydayHtml).toContain("Archive");
		expect(everydayHtml).toContain("Delete");

		const advancedHtml = renderToStaticMarkup(
			<ExperienceModeProvider initialMode="advanced">
				<PlanViewerModal
					open={true}
					group={sampleGroup}
					planRootPath="/home/brandon/Repos/caravail"
					canWriteLocal={true}
					reviewActions={noopReviewActions}
					onClose={() => {}}
					onRequestStatusUpdate={() => {}}
					onRequestCleanup={() => {}}
				/>
			</ExperienceModeProvider>,
		);
		expect(advancedHtml).toContain("Superseded");
		expect(advancedHtml).toContain("Park");
	});
});
