import type {
	PlanStatus,
	WorkerCurrentPhaseSummary,
	WorkerEvaluatedPhase,
	WorkerPlanItem,
} from "@/types/cleanup";

export interface LocalPhaseRollup {
	phaseCount: number;
	completedPhases: number;
	percentDone: number | null;
	currentPhase: WorkerCurrentPhaseSummary | null;
	evidenceBadge: string | null;
	evaluatedPhases: WorkerEvaluatedPhase[];
}

export function resolveLocalPhaseRollup(
	plan: WorkerPlanItem,
	resolvedStatus: PlanStatus,
): LocalPhaseRollup {
	if (plan.evaluated_phases && plan.evaluated_phases.length > 0) {
		return {
			phaseCount: plan.phase_count ?? 0,
			completedPhases: plan.completed_phases ?? 0,
			percentDone: plan.percent_done ?? null,
			currentPhase: plan.current_phase ?? null,
			evidenceBadge: plan.evidence_badge ?? null,
			evaluatedPhases: plan.evaluated_phases,
		};
	}

	const rawPhases = plan.phases ?? [];
	if (rawPhases.length === 0) {
		const total = plan.open_tasks + plan.done_tasks + (plan.partial_tasks ?? 0);
		return {
			phaseCount: plan.phase_count ?? 0,
			completedPhases: plan.completed_phases ?? 0,
			percentDone:
				plan.percent_done !== undefined
					? plan.percent_done
					: resolvedStatus === "done"
						? 100
						: total > 0
							? Math.round((plan.done_tasks / total) * 100)
							: null,
			currentPhase: plan.current_phase ?? null,
			evidenceBadge: plan.evidence_badge ?? null,
			evaluatedPhases: [],
		};
	}

	let totalCountable = 0;
	let totalComplete = 0;
	const evaluated: WorkerEvaluatedPhase[] = rawPhases.map((ph) => {
		const items = (ph.items ?? []).map((it) => ({
			text: it.text,
			status: it.status,
			source: it.named_file_exists ? "file_exists" : it.source,
			confidence: it.named_file_exists ? 0.45 : 0.9,
			likely_done_hint: Boolean(
				it.named_file_exists && (it.status === "incomplete" || it.status === "in_progress"),
			),
		}));
		let completeCount = 0;
		let inProgressCount = 0;
		let countableCount = 0;
		let deferredCount = 0;
		let ignoredCount = 0;
		for (const it of items) {
			if (it.status === "deferred") deferredCount += 1;
			else if (it.status === "ignored") ignoredCount += 1;
			else {
				countableCount += 1;
				if (it.status === "complete") completeCount += 1;
				else if (it.status === "in_progress") inProgressCount += 1;
			}
		}
		const hs = ph.heading_status?.toLowerCase();
		let status = "unknown";
		if (ph.is_deferred_section || hs === "deferred") status = "deferred";
		else if (hs === "ignored") status = "ignored";
		else if (hs === "complete" || (countableCount > 0 && completeCount === countableCount)) {
			status = "complete";
		} else if (hs === "in_progress" || completeCount > 0 || inProgressCount > 0) {
			status = "in_progress";
		} else if (countableCount > 0) {
			status = "not_started";
		}
		const pct =
			status === "complete"
				? 100
				: countableCount > 0
					? Math.round((completeCount / countableCount) * 100)
					: 0;
		if (status !== "deferred" && status !== "ignored") {
			totalCountable += countableCount;
			totalComplete += status === "complete" && countableCount > 0 ? countableCount : completeCount;
		}
		return {
			id: ph.id,
			label: ph.label,
			title: ph.title,
			keyword: ph.keyword,
			number: ph.number ?? null,
			level: ph.level,
			parent_id: ph.parent_id ?? null,
			status,
			source: hs ? "heading" : "text",
			confidence: hs ? 0.9 : 0.85,
			complete_count: completeCount,
			countable_count: countableCount,
			deferred_count: deferredCount,
			ignored_count: ignoredCount,
			percent_done: pct,
			evidence_note: null,
			items,
		};
	});

	const active = evaluated.filter((p) => p.status !== "deferred" && p.status !== "ignored");
	const completedPhases = active.filter((p) => p.status === "complete").length;
	const firstOpen = active.find((p) => p.status !== "complete") ?? null;
	const percentDone =
		resolvedStatus === "done"
			? 100
			: totalCountable > 0
				? Math.round((totalComplete / totalCountable) * 100)
				: active.length > 0
					? Math.round((completedPhases / active.length) * 100)
					: null;

	return {
		phaseCount: active.length,
		completedPhases,
		percentDone,
		currentPhase: firstOpen
			? {
					id: firstOpen.id,
					label: firstOpen.label,
					title: firstOpen.title,
					status: firstOpen.status,
					percent_done: firstOpen.percent_done,
				}
			: null,
		evidenceBadge: plan.evidence_badge ?? null,
		evaluatedPhases: evaluated,
	};
}
