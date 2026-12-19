import { extractPlanFamily, inferPlanStatus, type PlanInferenceResult } from "./plan_status";
import type {
	MergedPullRequestRow,
	PhaseEvidenceSource,
	PhaseItemStatus,
	PhaseStatus,
	PlanEntry,
	PlanPhase,
	PlanPhaseItem,
	RepoState,
} from "./types";

const DAY_SECS = 86400;

export interface EvaluatedPhaseItem {
	text: string;
	status: PhaseItemStatus;
	source: PhaseEvidenceSource;
	confidence: number;
	likely_done_hint: boolean;
}

export interface EvaluatedPhase {
	id: string;
	label: string;
	title: string;
	keyword: string;
	number: string | null;
	level: number;
	parent_id: string | null;
	status: PhaseStatus;
	source: PhaseEvidenceSource;
	confidence: number;
	complete_count: number;
	countable_count: number;
	deferred_count: number;
	ignored_count: number;
	percent_done: number;
	evidence_note: string | null;
	items: EvaluatedPhaseItem[];
}

export interface CurrentPhaseSummary {
	id: string;
	label: string;
	title: string;
	status: PhaseStatus;
	percent_done: number;
}

export interface PlanPhaseProgress {
	phase_count: number;
	completed_phases: number;
	current_phase: CurrentPhaseSummary | null;
	percent_done: number | null;
	countable_items: number;
	completed_items: number;
	evidence_badge: string | null;
	phases: EvaluatedPhase[];
	truncated: boolean;
}

function normalizeItemStatus(raw: string): PhaseItemStatus {
	switch (raw.trim().toLowerCase()) {
		case "complete":
			return "complete";
		case "incomplete":
			return "incomplete";
		case "in_progress":
			return "in_progress";
		case "deferred":
			return "deferred";
		case "ignored":
			return "ignored";
		default:
			return "unknown";
	}
}

function normalizeItemSource(raw: string): PhaseEvidenceSource {
	switch (raw.trim().toLowerCase()) {
		case "table":
			return "table";
		case "section":
			return "section";
		case "heading":
			return "heading";
		default:
			return "text";
	}
}

function slugTokensForEvidence(plan: PlanEntry): string[] {
	const fam = extractPlanFamily(plan.path);
	const raw = `${fam.family_slug} ${plan.title ?? ""}`.toLowerCase();
	const stop = new Set([
		"plan",
		"spec",
		"handoff",
		"phase",
		"step",
		"the",
		"and",
		"for",
		"with",
		"from",
		"into",
		"repotracker",
	]);
	const out: string[] = [];
	for (const tok of raw.split(/[^a-z0-9]+/)) {
		if (tok.length >= 4 && !stop.has(tok) && !/^\d+$/.test(tok) && !out.includes(tok)) {
			out.push(tok);
		}
	}
	return out;
}

function phaseMatchesText(phase: PlanPhase, textLower: string): boolean {
	if (phase.number) {
		const kw = phase.keyword.toLowerCase();
		const num = phase.number.toLowerCase();
		if (textLower.includes(`${kw} ${num}`) || textLower.includes(`${kw}-${num}`)) {
			return true;
		}
	}
	return false;
}

function matchPhaseCommitEvidence(
	phase: PlanPhase,
	slugTokens: string[],
	repo: RepoState,
): { count: number; latestAt: number } | null {
	const commits = repo.recent_commits ?? [];
	if (commits.length === 0 || slugTokens.length === 0 || !phase.number) return null;

	let count = 0;
	let latestAt = 0;
	for (const c of commits) {
		const subj = (c.subject ?? "").toLowerCase();
		if (!subj) continue;
		if (!phaseMatchesText(phase, subj)) continue;
		if (!slugTokens.some((tok) => subj.includes(tok))) continue;
		count += 1;
		if (c.committed_at > latestAt) latestAt = c.committed_at;
	}
	return count > 0 ? { count, latestAt } : null;
}

function matchPhasePrEvidence(
	phase: PlanPhase,
	slugTokens: string[],
	mergedPrs: MergedPullRequestRow[],
): MergedPullRequestRow | null {
	if (mergedPrs.length === 0 || !phase.number) return null;
	for (const pr of mergedPrs) {
		const combined = `${pr.title} ${pr.head_ref_name ?? ""}`.toLowerCase();
		if (!phaseMatchesText(phase, combined)) continue;
		if (slugTokens.length === 0 || slugTokens.some((tok) => combined.includes(tok))) {
			return pr;
		}
	}
	return null;
}

function evaluatePhaseItem(item: PlanPhaseItem): EvaluatedPhaseItem {
	const status = normalizeItemStatus(item.status);
	const baseSource = normalizeItemSource(item.source);
	const baseConfidence = baseSource === "table" ? 0.9 : baseSource === "section" ? 0.8 : 0.95;

	// Weak hint only: named file exists never marks item complete
	if ((status === "incomplete" || status === "in_progress") && item.named_file_exists === true) {
		return {
			text: item.text,
			status,
			source: "file_exists",
			confidence: 0.45,
			likely_done_hint: true,
		};
	}

	return {
		text: item.text,
		status,
		source: baseSource,
		confidence: baseConfidence,
		likely_done_hint: false,
	};
}

export function evaluatePlanPhases(
	plan: PlanEntry,
	repo: RepoState,
	mergedPrs: MergedPullRequestRow[],
	planInference: PlanInferenceResult,
): PlanPhaseProgress {
	const rawPhases = plan.phases ?? [];
	const slugTokens = slugTokensForEvidence(plan);
	const wholePlanEvidenceSource: PhaseEvidenceSource | null =
		planInference.status === "done"
			? planInference.status_source === "merged_pr"
				? "pr"
				: planInference.status_source === "merged_branch"
					? "branch"
					: planInference.status_source === "changelog"
						? "changelog"
						: null
			: null;

	const evaluated: EvaluatedPhase[] = [];
	let totalCountable = 0;
	let totalCompleted = 0;
	let badge: string | null =
		wholePlanEvidenceSource === "pr"
			? "done (from PR)"
			: wholePlanEvidenceSource === "branch"
				? "done (from branch)"
				: wholePlanEvidenceSource === "changelog"
					? "done (from changelog)"
					: null;

	for (const raw of rawPhases) {
		const items = (raw.items ?? []).map(evaluatePhaseItem);
		let completeCount = 0;
		let inProgressCount = 0;
		let countableCount = 0;
		let deferredCount = 0;
		let ignoredCount = 0;
		let hasFileHint = false;

		for (const item of items) {
			if (item.likely_done_hint) hasFileHint = true;
			if (item.status === "deferred") {
				deferredCount += 1;
			} else if (item.status === "ignored") {
				ignoredCount += 1;
			} else {
				countableCount += 1;
				if (item.status === "complete") completeCount += 1;
				else if (item.status === "in_progress") inProgressCount += 1;
			}
		}

		let status: PhaseStatus = "unknown";
		let source: PhaseEvidenceSource = "text";
		let confidence = 0.5;
		let evidenceNote: string | null = null;

		const hs = raw.heading_status?.trim().toLowerCase() ?? null;
		if (raw.is_deferred_section || hs === "deferred") {
			status = "deferred";
			source = "heading";
			confidence = 0.9;
		} else if (hs === "ignored") {
			status = "ignored";
			source = "heading";
			confidence = 0.9;
		} else if (hs === "complete") {
			status = "complete";
			source = "heading";
			confidence = 0.95;
		} else if (wholePlanEvidenceSource) {
			status = "complete";
			source = wholePlanEvidenceSource;
			confidence = planInference.status_confidence;
			evidenceNote =
				wholePlanEvidenceSource === "pr" && planInference.linked_pr
					? `Matched merged PR #${planInference.linked_pr}`
					: wholePlanEvidenceSource === "branch" && planInference.linked_branch
						? `Matched merged branch ${planInference.linked_branch}`
						: "Matched shipped CHANGELOG";
		} else {
			const prHit = matchPhasePrEvidence(raw, slugTokens, mergedPrs);
			const commitHit = matchPhaseCommitEvidence(raw, slugTokens, repo);

			if (countableCount > 0 && completeCount === countableCount) {
				status = "complete";
				source = items.every((i) => i.source === "table") ? "table" : "text";
				confidence = 0.9;
			} else if (prHit) {
				status = "complete";
				source = "pr";
				confidence = 0.85;
				evidenceNote = `Merged PR #${prHit.pr_number}: ${prHit.title}`;
				if (!badge) badge = "done (from PR)";
			} else if (commitHit) {
				status = "complete";
				source = "commit";
				confidence = 0.65;
				evidenceNote = `${commitHit.count} commit(s) match ${raw.label}`;
				if (!badge) badge = "commits match phase";
			} else if (hs === "in_progress" || completeCount > 0 || inProgressCount > 0) {
				status = "in_progress";
				source = hs === "in_progress" ? "heading" : "text";
				confidence = 0.8;
			} else if (countableCount > 0) {
				status = "not_started";
				source = hasFileHint ? "file_exists" : "text";
				confidence = hasFileHint ? 0.45 : 0.75;
				if (hasFileHint) evidenceNote = "Named file(s) exist (likely started)";
			} else if (deferredCount > 0) {
				status = "deferred";
				source = "section";
				confidence = 0.8;
			} else if (ignoredCount > 0) {
				status = "ignored";
				source = "text";
				confidence = 0.8;
			}
		}

		const phasePercent =
			status === "complete"
				? 100
				: countableCount > 0
					? Math.round((completeCount / countableCount) * 100)
					: 0;

		const isCountablePhase = status !== "deferred" && status !== "ignored";
		if (isCountablePhase) {
			totalCountable += countableCount;
			totalCompleted +=
				status === "complete" && countableCount > 0 ? countableCount : completeCount;
		}

		evaluated.push({
			id: raw.id,
			label: raw.label,
			title: raw.title,
			keyword: raw.keyword,
			number: raw.number ?? null,
			level: raw.level,
			parent_id: raw.parent_id ?? null,
			status,
			source,
			confidence,
			complete_count: completeCount,
			countable_count: countableCount,
			deferred_count: deferredCount,
			ignored_count: ignoredCount,
			percent_done: phasePercent,
			evidence_note: evidenceNote,
			items,
		});
	}

	const activePhases = evaluated.filter((p) => p.status !== "deferred" && p.status !== "ignored");
	const completedPhases = activePhases.filter((p) => p.status === "complete").length;
	const firstOpen = activePhases.find((p) => p.status !== "complete") ?? null;

	let percentDone: number | null = null;
	if (planInference.status === "done") {
		percentDone = 100;
	} else if (totalCountable > 0) {
		percentDone = Math.round((totalCompleted / totalCountable) * 100);
	} else if (activePhases.length > 0) {
		percentDone = Math.round((completedPhases / activePhases.length) * 100);
	} else if (plan.open_tasks + plan.done_tasks + (plan.partial_tasks ?? 0) > 0) {
		const total = plan.open_tasks + plan.done_tasks + (plan.partial_tasks ?? 0);
		percentDone = Math.round((plan.done_tasks / total) * 100);
	}

	return {
		phase_count: activePhases.length,
		completed_phases: completedPhases,
		current_phase: firstOpen
			? {
					id: firstOpen.id,
					label: firstOpen.label,
					title: firstOpen.title,
					status: firstOpen.status,
					percent_done: firstOpen.percent_done,
				}
			: null,
		percent_done: percentDone,
		countable_items: totalCountable,
		completed_items: totalCompleted,
		evidence_badge: badge,
		phases: evaluated,
		truncated: Boolean(plan.phase_items_truncated),
	};
}

export function evaluateStalledPhaseAttention(
	machineId: string,
	repo: RepoState,
	nowSecs: number,
	stalledPhaseDays: number,
): Array<{
	item_key: string;
	kind: "stalled_phase";
	machine_id: string;
	repo_key: string;
	ref_name: string | null;
	severity: number;
	age_secs: number;
	reason: string;
	computed_at: number;
}> {
	const plans = repo.plans ?? [];
	if (plans.length === 0 || stalledPhaseDays <= 0) return [];
	const cutoff = stalledPhaseDays * DAY_SECS;

	const stalled: Array<{ path: string; title: string; phaseLabel: string; age: number }> = [];
	for (const plan of plans) {
		if (plan.is_handoff || !plan.phases || plan.phases.length === 0) continue;
		const inf = inferPlanStatus(plan, repo, [], nowSecs, 30);
		if (
			inf.status === "done" ||
			inf.status === "dropped" ||
			inf.status === "parked" ||
			inf.status === "superseded" ||
			inf.status === "reference"
		) {
			continue;
		}
		const progress = evaluatePlanPhases(plan, repo, [], inf);
		if (!progress.current_phase || progress.phase_count === 0) continue;
		// Only flag plans that actually started or have open phase items
		const hasMovement =
			progress.completed_phases > 0 ||
			progress.current_phase.status === "in_progress" ||
			progress.countable_items > 0;
		if (!hasMovement) continue;
		const age = plan.modified_at > 0 ? Math.max(0, nowSecs - plan.modified_at) : 0;
		if (age >= cutoff) {
			stalled.push({
				path: plan.path,
				title: plan.title ?? plan.path,
				phaseLabel: progress.current_phase.label,
				age,
			});
		}
	}

	if (stalled.length === 0) return [];
	if (stalled.length <= 5) {
		return stalled.map((s) => {
			const days = Math.floor(s.age / DAY_SECS);
			return {
				item_key: `stalled_phase:${machineId}:${repo.repo_key}:${s.path}`,
				kind: "stalled_phase" as const,
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: `${s.path} (${s.phaseLabel})`,
				severity: days >= 60 ? 2 : 1,
				age_secs: s.age,
				reason: `Plan '${s.title}' stalled in ${s.phaseLabel} for ${days}d`,
				computed_at: nowSecs,
			};
		});
	}

	const maxAge = Math.max(...stalled.map((s) => s.age));
	const days = Math.floor(maxAge / DAY_SECS);
	return [
		{
			item_key: `stalled_phase:${machineId}:${repo.repo_key}:summary`,
			kind: "stalled_phase",
			machine_id: machineId,
			repo_key: repo.repo_key,
			ref_name: null,
			severity: days >= 60 ? 2 : 1,
			age_secs: maxAge,
			reason: `${stalled.length} plan(s) stalled in a phase (oldest ${days}d)`,
			computed_at: nowSecs,
		},
	];
}
