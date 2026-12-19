import type { CurrentPhaseSummary, EvaluatedPhase } from "./plan_phases";
import type { PlanEntry, PlanFamilyMember, PlanStatus, PlanStatusSource } from "./types";

export interface PlanQueryItem extends PlanEntry {
	machine_id: string;
	repo_key: string;
	canonical_repo_key: string;
	repo_name: string;
	pinned: boolean;
	status: PlanStatus;
	status_source: PlanStatusSource;
	status_confidence: number;
	linked_branch: string | null;
	linked_pr: number | null;
	family_slug: string;
	family_role: "plan" | "spec" | "handoff";
	plans_truncated: boolean;
	phase_count?: number;
	completed_phases?: number;
	percent_done?: number | null;
	current_phase?: CurrentPhaseSummary | null;
	evidence_badge?: string | null;
	evaluated_phases?: EvaluatedPhase[];
	tags?: string[];
	tag_source?: "frontmatter" | "manual" | "ai" | "keyword" | "none";
	needs_review?: boolean;
}

export interface PlanMachineOccurrence {
	machine_id: string;
	open_tasks: number;
	done_tasks: number;
	partial_tasks: number;
	modified_at: number;
	committed: boolean;
	status: PlanStatus;
}

export interface DeduplicatedPlanItem {
	repo_key: string;
	repo_name: string;
	pinned: boolean;
	path: string;
	title: string | null;
	open_tasks: number;
	done_tasks: number;
	partial_tasks: number;
	modified_at: number;
	committed: boolean;
	has_uncommitted: boolean;
	is_handoff: boolean;
	counts_differ: boolean;
	status: PlanStatus;
	status_source: PlanStatusSource;
	status_confidence: number;
	frontmatter_status: string | null;
	linked_branch: string | null;
	linked_pr: number | null;
	source_branch: string | null;
	source_worktree: string | null;
	family_slug: string;
	family_members: PlanFamilyMember[];
	plans_truncated: boolean;
	phase_count: number;
	completed_phases: number;
	percent_done: number | null;
	current_phase: CurrentPhaseSummary | null;
	evidence_badge: string | null;
	tags: string[];
	tag_source: "frontmatter" | "manual" | "ai" | "keyword" | "none";
	needs_review: boolean;
	machines: string[];
	machine_details: PlanMachineOccurrence[];
}

export function planGroupKey(repoKey: string, path: string): string {
	return `${repoKey.trim().toLowerCase()}::${path.replace(/\\/g, "/").trim().toLowerCase()}`;
}

export function toDisplayPath(path: string): string {
	return path.replace(/\\/g, "/").trim();
}

function rolePriority(role: "plan" | "spec" | "handoff"): number {
	if (role === "plan") return 3;
	if (role === "spec") return 2;
	return 1;
}

export function pickPrimaryPlanEntry(items: PlanQueryItem[]): PlanQueryItem {
	const first = items[0];
	if (!first) {
		throw new Error("pickPrimaryPlanEntry called with empty list");
	}
	return items.reduce((best, cur) => {
		const roleDiff = rolePriority(cur.family_role) - rolePriority(best.family_role);
		if (roleDiff !== 0) return roleDiff > 0 ? cur : best;
		if (cur.modified_at !== best.modified_at) {
			return cur.modified_at > best.modified_at ? cur : best;
		}
		if (cur.committed !== best.committed) return !cur.committed ? cur : best;
		return cur.open_tasks > best.open_tasks ? cur : best;
	});
}

export function deduplicatePlanItems(
	items: PlanQueryItem[],
	groupFamilies = true,
): DeduplicatedPlanItem[] {
	const pathBuckets = new Map<string, Map<string, PlanQueryItem>>();
	for (const item of items) {
		const repoKey = item.canonical_repo_key || item.repo_key;
		const wtSuffix = item.source_worktree ? `@@${item.source_branch ?? item.source_worktree}` : "";
		const idKey = item.plan_id?.trim().toLowerCase();
		const baseKey = idKey ? `${repoKey}::id::${idKey}` : planGroupKey(repoKey, item.path);
		const key = `${baseKey}${wtSuffix}`;
		let byMachine = pathBuckets.get(key);
		if (!byMachine) {
			byMachine = new Map<string, PlanQueryItem>();
			pathBuckets.set(key, byMachine);
		}
		const prev = byMachine.get(item.machine_id);
		if (
			!prev ||
			item.modified_at > prev.modified_at ||
			(item.modified_at === prev.modified_at && item.open_tasks > prev.open_tasks)
		) {
			byMachine.set(item.machine_id, item);
		}
	}

	const familyBuckets = new Map<string, PlanQueryItem[][]>();
	for (const byMachine of pathBuckets.values()) {
		const entries = Array.from(byMachine.values());
		const sample = entries[0];
		if (!sample) continue;
		const repoKey = sample.canonical_repo_key || sample.repo_key;
		const fKey =
			groupFamilies && !sample.source_worktree
				? `${repoKey}::family::${sample.family_slug}`
				: `${planGroupKey(repoKey, sample.path)}::${sample.source_worktree ?? ""}`;
		const list = familyBuckets.get(fKey) ?? [];
		list.push(entries);
		familyBuckets.set(fKey, list);
	}

	const grouped: DeduplicatedPlanItem[] = [];
	for (const memberLists of familyBuckets.values()) {
		const allEntries = memberLists.flat();
		const primary = pickPrimaryPlanEntry(allEntries);
		const primaryPathNorm = toDisplayPath(primary.path).toLowerCase();
		const primaryEntries = allEntries.filter(
			(e) => toDisplayPath(e.path).toLowerCase() === primaryPathNorm,
		);
		const activeEntries = primaryEntries.length > 0 ? primaryEntries : allEntries;

		const byMachineMap = new Map<string, PlanQueryItem>();
		for (const e of activeEntries) {
			const prev = byMachineMap.get(e.machine_id);
			if (!prev || e.modified_at > prev.modified_at) {
				byMachineMap.set(e.machine_id, e);
			}
		}

		const machineDetails: PlanMachineOccurrence[] = Array.from(byMachineMap.values())
			.map((e) => ({
				machine_id: e.machine_id,
				open_tasks: e.open_tasks,
				done_tasks: e.done_tasks,
				partial_tasks: e.partial_tasks ?? 0,
				modified_at: e.modified_at,
				committed: e.committed,
				status: e.status,
			}))
			.sort((a, b) => a.machine_id.localeCompare(b.machine_id));

		const familyMembers: PlanFamilyMember[] = memberLists
			.map((entriesForPath) => {
				const rep = pickPrimaryPlanEntry(entriesForPath);
				return {
					path: toDisplayPath(rep.path),
					role: rep.family_role,
					title: rep.title,
					open_tasks: Math.max(...entriesForPath.map((e) => e.open_tasks)),
					done_tasks: Math.max(...entriesForPath.map((e) => e.done_tasks)),
					modified_at: Math.max(...entriesForPath.map((e) => e.modified_at)),
					committed: entriesForPath.every((e) => e.committed),
				};
			})
			.sort((a, b) => rolePriority(b.role) - rolePriority(a.role) || a.path.localeCompare(b.path));

		let openTasks = 0;
		let doneTasks = 0;
		let partialTasks = 0;
		let modifiedAt = 0;
		let pinned = false;
		let isHandoff = primary.is_handoff;
		let hasUncommitted = false;
		let truncated = false;

		for (const e of allEntries) {
			if (e.modified_at > modifiedAt) modifiedAt = e.modified_at;
			if (e.pinned) pinned = true;
			if (!e.committed) hasUncommitted = true;
			if (e.plans_truncated) truncated = true;
		}
		for (const e of activeEntries) {
			if (e.open_tasks > openTasks) openTasks = e.open_tasks;
			if (e.done_tasks > doneTasks) doneTasks = e.done_tasks;
			if ((e.partial_tasks ?? 0) > partialTasks) partialTasks = e.partial_tasks ?? 0;
		}
		if (familyMembers.some((m) => m.role === "plan")) {
			isHandoff = false;
		}

		const firstDetail = machineDetails[0];
		const countsDiffer =
			machineDetails.length > 1 &&
			firstDetail !== undefined &&
			machineDetails.some(
				(d) => d.open_tasks !== firstDetail.open_tasks || d.done_tasks !== firstDetail.done_tasks,
			);

		const title = primary.title ?? allEntries.find((e) => e.title !== null)?.title ?? null;

		grouped.push({
			repo_key: primary.canonical_repo_key || primary.repo_key,
			repo_name: primary.repo_name,
			pinned,
			path: toDisplayPath(primary.path),
			title,
			open_tasks: openTasks,
			done_tasks: doneTasks,
			partial_tasks: partialTasks,
			modified_at: modifiedAt,
			committed: !hasUncommitted,
			has_uncommitted: hasUncommitted,
			is_handoff: isHandoff,
			counts_differ: countsDiffer,
			status: primary.status,
			status_source: primary.status_source,
			status_confidence: primary.status_confidence,
			frontmatter_status: primary.frontmatter_status ?? null,
			linked_branch: primary.linked_branch,
			linked_pr: primary.linked_pr,
			source_branch: primary.source_branch ?? null,
			source_worktree: primary.source_worktree ?? null,
			family_slug: primary.family_slug,
			family_members: familyMembers,
			plans_truncated: truncated,
			phase_count: primary.phase_count ?? 0,
			completed_phases: primary.completed_phases ?? 0,
			percent_done: primary.percent_done ?? null,
			current_phase: primary.current_phase ?? null,
			evidence_badge: primary.evidence_badge ?? null,
			tags: primary.tags ?? [],
			tag_source: primary.tag_source ?? "none",
			needs_review: primary.needs_review ?? false,
			machines: machineDetails.map((d) => d.machine_id),
			machine_details: machineDetails,
		});
	}

	grouped.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.open_tasks !== b.open_tasks) return b.open_tasks - a.open_tasks;
		if (a.modified_at !== b.modified_at) return b.modified_at - a.modified_at;
		const byRepo = a.repo_name.localeCompare(b.repo_name);
		if (byRepo !== 0) return byRepo;
		return a.path.localeCompare(b.path);
	});

	return grouped;
}
