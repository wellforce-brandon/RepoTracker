import {
	cleanDisplayText,
	type MarkdownSection,
	normalizeMatchKey,
	parseMarkdownSections,
	type RawSectionTask,
	type VisualOutlineHeading,
	type VisualPlanStatus,
	type VisualTaskStatus,
} from "@/lib/plan-visual-sections";
import type { WorkerEvaluatedPhase, WorkerEvaluatedPhaseItem } from "@/types/cleanup";

export type { VisualOutlineHeading, VisualPlanStatus, VisualTaskStatus };

export type PlanViewerMode = "visual" | "rendered" | "raw";
export type PlanVisualLayout = "timeline" | "pipeline" | "board" | "focus";
export type PlanBoardGrouping = "phase" | "step" | "task";

export interface VisualPlanTask {
	id: string;
	text: string;
	status: VisualTaskStatus;
	source: string;
	likelyDoneHint: boolean;
	parentPhaseId: string;
	parentPhaseLabel: string;
	parentPhaseTitle: string;
	anchorId: string | null;
}

export interface VisualPlanStage {
	id: string;
	keyword: string;
	number: string | null;
	label: string;
	title: string;
	level: number;
	parentId: string | null;
	status: VisualPlanStatus;
	completeCount: number;
	inProgressCount: number;
	incompleteCount: number;
	countableCount: number;
	percentDone: number;
	evidenceSource: string | null;
	evidenceNote: string | null;
	summarySnippet: string | null;
	anchorId: string | null;
	tasks: VisualPlanTask[];
	children: VisualPlanStage[];
}

export interface VisualPlanModel {
	stages: VisualPlanStage[];
	flatStages: VisualPlanStage[];
	allTasks: VisualPlanTask[];
	totalCountable: number;
	totalComplete: number;
	totalInProgress: number;
	totalIncomplete: number;
	overallPercent: number;
	currentFocusStage: VisualPlanStage | null;
	completedStages: VisualPlanStage[];
	deferredStages: VisualPlanStage[];
	outlineHeadings: VisualOutlineHeading[];
	hasStructuredPhases: boolean;
	sourceMode: "evaluated" | "markdown_keywords" | "markdown_fallback" | "empty";
}

const REPO_EVIDENCE_SOURCES = new Set(["pr", "branch", "changelog", "commit", "file_exists"]);

export function parsePlanViewerMode(raw: string | null | undefined): PlanViewerMode {
	if (raw === "visual" || raw === "rendered" || raw === "raw") return raw;
	return "rendered";
}

export function parsePlanVisualLayout(raw: string | null | undefined): PlanVisualLayout {
	if (raw === "timeline" || raw === "pipeline" || raw === "board" || raw === "focus") return raw;
	return "timeline";
}

export function parsePlanBoardGrouping(raw: string | null | undefined): PlanBoardGrouping {
	if (raw === "phase" || raw === "step" || raw === "task") return raw;
	return "phase";
}

function coerceStageStatus(raw: string): VisualPlanStatus {
	switch (raw.trim().toLowerCase()) {
		case "complete":
		case "done":
			return "complete";
		case "in_progress":
		case "partial":
			return "in_progress";
		case "deferred":
			return "deferred";
		case "ignored":
			return "ignored";
		default:
			return "incomplete";
	}
}

function coerceTaskStatus(raw: string): VisualTaskStatus {
	const lower = raw.trim().toLowerCase();
	if (lower === "complete" || lower === "done") return "complete";
	if (lower === "in_progress" || lower === "partial") return "in_progress";
	return "incomplete";
}

function capitalizeWord(word: string): string {
	return word ? `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}` : "";
}

function computeStageMetrics(
	tasks: VisualPlanTask[],
	fallbackStatus: VisualPlanStatus,
	preserveStatus: boolean,
): {
	completeCount: number;
	inProgressCount: number;
	incompleteCount: number;
	countableCount: number;
	percentDone: number;
	status: VisualPlanStatus;
} {
	const completeCount = tasks.filter((t) => t.status === "complete").length;
	const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
	const incompleteCount = tasks.filter((t) => t.status === "incomplete").length;
	const countableCount = tasks.length;

	if (preserveStatus) {
		const percentDone =
			fallbackStatus === "complete"
				? 100
				: countableCount > 0
					? Math.round((completeCount / countableCount) * 100)
					: 0;
		return {
			completeCount,
			inProgressCount,
			incompleteCount,
			countableCount,
			percentDone,
			status: fallbackStatus,
		};
	}

	if (countableCount === 0) {
		return {
			completeCount: 0,
			inProgressCount: 0,
			incompleteCount: 0,
			countableCount: 0,
			percentDone: fallbackStatus === "complete" ? 100 : 0,
			status: fallbackStatus,
		};
	}

	const percentDone = Math.round((completeCount / countableCount) * 100);
	const status: VisualPlanStatus =
		completeCount === countableCount
			? "complete"
			: completeCount > 0 || inProgressCount > 0
				? "in_progress"
				: "incomplete";
	return {
		completeCount,
		inProgressCount,
		incompleteCount,
		countableCount,
		percentDone,
		status,
	};
}

function matchLikelyDoneHint(text: string, evalItems: WorkerEvaluatedPhaseItem[]): boolean {
	const norm = normalizeMatchKey(text);
	if (!norm) return false;
	return evalItems.some((item) => {
		if (!item.likely_done_hint) return false;
		const evalNorm = normalizeMatchKey(item.text);
		return (
			evalNorm.length > 0 &&
			(norm === evalNorm || norm.includes(evalNorm) || evalNorm.includes(norm))
		);
	});
}

function linkStageHierarchy(flat: VisualPlanStage[]): VisualPlanStage[] {
	const byId = new Map<string, VisualPlanStage>();
	for (const stage of flat) {
		stage.children = [];
		byId.set(stage.id, stage);
	}
	const roots: VisualPlanStage[] = [];
	for (const stage of flat) {
		if (stage.parentId && byId.has(stage.parentId) && stage.parentId !== stage.id) {
			byId.get(stage.parentId)?.children.push(stage);
		} else {
			roots.push(stage);
		}
	}
	return roots;
}

function buildFromEvaluatedPhases(
	evaluatedPhases: WorkerEvaluatedPhase[],
	sections: MarkdownSection[],
): VisualPlanStage[] {
	const byTitle = new Map<string, MarkdownSection>();
	const byKwNum = new Map<string, MarkdownSection>();
	for (const sec of sections) {
		const norm = normalizeMatchKey(sec.title);
		if (norm && !byTitle.has(norm)) byTitle.set(norm, sec);
		if (sec.keyword && sec.number) {
			const key = `${sec.keyword}:${sec.number}`;
			if (!byKwNum.has(key)) byKwNum.set(key, sec);
		}
	}

	return evaluatedPhases.map((phase) => {
		const kwKey =
			phase.keyword && phase.number
				? `${phase.keyword.toLowerCase()}:${phase.number.toLowerCase()}`
				: null;
		const matched =
			byTitle.get(normalizeMatchKey(phase.title)) ??
			(kwKey ? byKwNum.get(kwKey) : undefined) ??
			null;
		const anchorId = matched?.anchorId ?? null;
		const label =
			phase.label ||
			(phase.number ? `${capitalizeWord(phase.keyword)} ${phase.number}` : phase.title);

		const tasks: VisualPlanTask[] =
			matched && matched.tasks.length > 0
				? matched.tasks.map((t, idx) => ({
						id: `${phase.id}-t-${idx}`,
						text: t.text,
						status: t.status,
						source: t.source,
						likelyDoneHint: matchLikelyDoneHint(t.text, phase.items),
						parentPhaseId: phase.id,
						parentPhaseLabel: label,
						parentPhaseTitle: phase.title,
						anchorId,
					}))
				: phase.items.map((item, idx) => ({
						id: `${phase.id}-e-${idx}`,
						text: cleanDisplayText(item.text) || "(redacted)",
						status: coerceTaskStatus(item.status),
						source: item.source,
						likelyDoneHint: Boolean(item.likely_done_hint),
						parentPhaseId: phase.id,
						parentPhaseLabel: label,
						parentPhaseTitle: phase.title,
						anchorId,
					}));

		const evalStatus = coerceStageStatus(phase.status);
		const isRepoEvidence = REPO_EVIDENCE_SOURCES.has(phase.source);
		const preserveStatus =
			evalStatus === "deferred" ||
			evalStatus === "ignored" ||
			(isRepoEvidence && evalStatus === "complete");
		const metrics = computeStageMetrics(tasks, evalStatus, preserveStatus);

		return {
			id: phase.id,
			keyword: phase.keyword || "phase",
			number: phase.number ?? null,
			label,
			title: cleanDisplayText(phase.title),
			level: phase.level,
			parentId: phase.parent_id ?? null,
			status: metrics.status,
			completeCount:
				metrics.completeCount || (evalStatus === "complete" ? phase.complete_count : 0),
			inProgressCount: metrics.inProgressCount,
			incompleteCount: metrics.incompleteCount,
			countableCount: metrics.countableCount || phase.countable_count,
			percentDone: metrics.countableCount > 0 ? metrics.percentDone : phase.percent_done,
			evidenceSource: isRepoEvidence ? phase.source : null,
			evidenceNote: phase.evidence_note ?? null,
			summarySnippet: matched?.summarySnippet ?? null,
			anchorId,
			tasks,
			children: [],
		};
	});
}

function buildFromMarkdownSections(
	sections: MarkdownSection[],
	rootTasks: RawSectionTask[],
): { flat: VisualPlanStage[]; mode: "markdown_keywords" | "markdown_fallback" | "empty" } {
	const keywordSections = sections.filter((s) => s.keyword !== null || s.deferred);
	const hasKeyword = sections.some((s) => s.keyword !== null);

	let chosen: MarkdownSection[] = [];
	let mode: "markdown_keywords" | "markdown_fallback" | "empty" = "empty";

	if (hasKeyword) {
		chosen = keywordSections;
		mode = "markdown_keywords";
	} else {
		const taskSections = sections.filter((s) => s.tasks.length > 0 || s.deferred);
		if (taskSections.length > 0) {
			chosen = taskSections;
			mode = "markdown_fallback";
		} else if (rootTasks.length > 0) {
			chosen = [
				{
					anchorId: sections[0]?.anchorId ?? "md-tasks",
					level: 2,
					title: sections[0]?.title ?? "Tasks",
					keyword: null,
					number: "1",
					deferred: false,
					headingStatus: null,
					summarySnippet: null,
					tasks: rootTasks,
				},
			];
			mode = "markdown_fallback";
		}
	}

	if (chosen.length === 0) {
		return { flat: [], mode: "empty" };
	}

	const stack: Array<{ id: string; level: number; number: string | null }> = [];
	const flat: VisualPlanStage[] = chosen.map((sec, idx) => {
		const id = `${sec.anchorId}-${idx}`;
		const label =
			sec.keyword && sec.number
				? `${capitalizeWord(sec.keyword)} ${sec.number}`
				: sec.deferred
					? "Deferred"
					: `Section ${idx + 1}`;

		while (stack.length > 0 && (stack[stack.length - 1]?.level ?? 0) >= sec.level) {
			stack.pop();
		}
		const parentId =
			!sec.deferred && stack.length > 0 ? (stack[stack.length - 1]?.id ?? null) : null;
		if (!sec.deferred) {
			stack.push({ id, level: sec.level, number: sec.number });
		}

		const tasks: VisualPlanTask[] = sec.tasks.map((t, tIdx) => ({
			id: `${id}-t-${tIdx}`,
			text: t.text,
			status: t.status,
			source: t.source,
			likelyDoneHint: false,
			parentPhaseId: id,
			parentPhaseLabel: label,
			parentPhaseTitle: sec.title,
			anchorId: sec.anchorId,
		}));

		const fallbackStatus: VisualPlanStatus = sec.deferred
			? "deferred"
			: (sec.headingStatus ?? "incomplete");
		const metrics = computeStageMetrics(tasks, fallbackStatus, sec.deferred);

		return {
			id,
			keyword: sec.keyword ?? (sec.deferred ? "deferred" : "section"),
			number: sec.number,
			label,
			title: sec.title,
			level: sec.level,
			parentId,
			status: metrics.status,
			completeCount: metrics.completeCount,
			inProgressCount: metrics.inProgressCount,
			incompleteCount: metrics.incompleteCount,
			countableCount: metrics.countableCount,
			percentDone: metrics.percentDone,
			evidenceSource: null,
			evidenceNote: null,
			summarySnippet: sec.summarySnippet,
			anchorId: sec.anchorId,
			tasks,
			children: [],
		};
	});

	return { flat, mode };
}

export function buildVisualPlanModel(
	content: string,
	evaluatedPhases: WorkerEvaluatedPhase[] = [],
): VisualPlanModel {
	const { sections, outlineHeadings, rootTasks } = parseMarkdownSections(content);

	let flatStages: VisualPlanStage[];
	let sourceMode: VisualPlanModel["sourceMode"];

	if (evaluatedPhases.length > 0) {
		flatStages = buildFromEvaluatedPhases(evaluatedPhases, sections);
		sourceMode = "evaluated";
	} else {
		const parsed = buildFromMarkdownSections(sections, rootTasks);
		flatStages = parsed.flat;
		sourceMode = parsed.mode;
	}

	const stages = linkStageHierarchy(flatStages);
	const allTasks = flatStages.flatMap((s) => s.tasks);
	const activeTasks = flatStages
		.filter((s) => s.status !== "deferred" && s.status !== "ignored")
		.flatMap((s) => s.tasks);

	const totalComplete = activeTasks.filter((t) => t.status === "complete").length;
	const totalInProgress = activeTasks.filter((t) => t.status === "in_progress").length;
	const totalIncomplete = activeTasks.filter((t) => t.status === "incomplete").length;
	const totalCountable = activeTasks.length;

	const nonDeferredStages = flatStages.filter(
		(s) => s.status !== "deferred" && s.status !== "ignored",
	);
	const completedStages = nonDeferredStages.filter((s) => s.status === "complete");
	const deferredStages = flatStages.filter(
		(s) => s.status === "deferred" || s.status === "ignored",
	);

	const overallPercent =
		totalCountable > 0
			? Math.round((totalComplete / totalCountable) * 100)
			: nonDeferredStages.length > 0
				? Math.round((completedStages.length / nonDeferredStages.length) * 100)
				: 0;

	const currentFocusStage =
		nonDeferredStages.find((s) => s.status === "in_progress") ??
		nonDeferredStages.find((s) => s.status === "incomplete") ??
		null;

	return {
		stages,
		flatStages,
		allTasks,
		totalCountable,
		totalComplete,
		totalInProgress,
		totalIncomplete,
		overallPercent,
		currentFocusStage,
		completedStages,
		deferredStages,
		outlineHeadings,
		hasStructuredPhases: flatStages.length > 0,
		sourceMode,
	};
}
