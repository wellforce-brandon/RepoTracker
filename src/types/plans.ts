import type { RepoRow } from "@/hooks/useRepos";
import type {
	PlanStatus,
	WorkerCurrentPhaseSummary,
	WorkerEvaluatedPhase,
	WorkerPlanFamilyMember,
	WorkerPlanItem,
	WritablePlanStatus,
} from "@/types/cleanup";
import type { MachineReposInput } from "@/types/compare";
import { resolveLocalPhaseRollup } from "@/types/plans-phases";

const DAY_SECS = 86400;
const DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}[-_]/;

export interface GroupedPlanMachine {
	machineId: string;
	displayName: string;
	openTasks: number;
	doneTasks: number;
	modifiedAt: number;
	committed: boolean;
	title: string | null;
}

export interface GroupedPlanItem {
	groupKey: string;
	repoKey: string;
	repoName: string;
	path: string;
	title: string | null;
	pinned: boolean;
	isHandoff: boolean;
	openTasks: number;
	doneTasks: number;
	partialTasks: number;
	modifiedAt: number;
	hasUncommitted: boolean;
	allUncommitted: boolean;
	countsDiffer: boolean;
	primaryMachineId: string;
	machines: GroupedPlanMachine[];
	status: PlanStatus;
	statusSource: string;
	statusConfidence: number;
	frontmatterStatus: string | null;
	sourceBranch: string | null;
	sourceWorktree: string | null;
	familySlug: string;
	familyMembers: WorkerPlanFamilyMember[];
	plansTruncated: boolean;
	phaseCount: number;
	completedPhases: number;
	percentDone: number | null;
	currentPhase: WorkerCurrentPhaseSummary | null;
	evidenceBadge: string | null;
	evaluatedPhases: WorkerEvaluatedPhase[];
	tags: string[];
	tagSource: string;
	needsReview: boolean;
	openTaskItems: string[];
}

export interface GroupPlansOptions {
	machineDisplayNames?: ReadonlyMap<string, string>;
	localMachineId?: string;
	staleDays?: number;
	nowSecs?: number;
}

interface PlanBucketEntry {
	plan: WorkerPlanItem;
	displayPath: string;
}

export function normalizePlanPath(path: string): string {
	return path.replace(/\\/g, "/").trim().toLowerCase();
}

export function planGroupKey(repoKey: string, path: string): string {
	return `${repoKey.trim().toLowerCase()}::${normalizePlanPath(path)}`;
}

function toDisplayPath(path: string): string {
	return path.replace(/\\/g, "/").trim();
}

function compareByName(a: string, b: string): number {
	return a.localeCompare(b, undefined, { sensitivity: "base" });
}

export function extractLocalPlanFamily(path: string): { slug: string; role: string } {
	const norm = normalizePlanPath(path);
	const file = norm.split("/").pop() ?? norm;
	const stem = file.replace(/\.md$/i, "");
	let role = "plan";
	let base = stem;
	if (stem.endsWith("-handoff") || stem === "handoff" || norm.includes("/handoffs/")) {
		role = "handoff";
		base = stem.replace(/-handoff$/, "");
	} else if (stem.endsWith("-spec")) {
		role = "spec";
		base = stem.replace(/-spec$/, "");
	} else if (stem.endsWith("-plan")) {
		role = "plan";
		base = stem.replace(/-plan$/, "");
	}
	const slug = (base.replace(DATE_PREFIX_RE, "") || base)
		.replace(/[_\s]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
	return { slug: slug || stem, role };
}

function coercePlanStatus(raw: string | null | undefined): PlanStatus | null {
	if (!raw) return null;
	switch (raw.trim().toLowerCase()) {
		case "active":
		case "done":
		case "dropped":
		case "parked":
		case "superseded":
		case "stale":
		case "reference":
		case "unknown":
			return raw.trim().toLowerCase() as PlanStatus;
		default:
			return null;
	}
}

function resolvePlanStatusFallback(
	plan: WorkerPlanItem,
	nowSecs: number,
	staleDays: number,
): { status: PlanStatus; source: string; confidence: number } {
	const fromWorker = coercePlanStatus(plan.status);
	if (fromWorker) {
		return {
			status: fromWorker,
			source: plan.status_source ?? "worker",
			confidence: plan.status_confidence ?? 0.8,
		};
	}
	const fm = coercePlanStatus(plan.frontmatter_status);
	if (fm) return { status: fm, source: "frontmatter", confidence: 1.0 };
	const body = coercePlanStatus(plan.body_status);
	if (body) return { status: body, source: "status_line", confidence: 0.9 };

	const partial = plan.partial_tasks ?? 0;
	const hasBoxes = plan.open_tasks > 0 || plan.done_tasks > 0 || partial > 0;
	if (!hasBoxes && plan.is_handoff) {
		return { status: "reference", source: "path", confidence: 0.75 };
	}
	const isStale = plan.modified_at > 0 && nowSecs - plan.modified_at >= staleDays * DAY_SECS;
	if (hasBoxes) {
		if (plan.open_tasks === 0 && partial === 0 && plan.done_tasks > 0) {
			return { status: "done", source: "checkboxes", confidence: 0.85 };
		}
		return isStale
			? { status: "stale", source: "age", confidence: 0.65 }
			: { status: "active", source: "checkboxes", confidence: 0.75 };
	}
	return isStale
		? { status: "stale", source: "age", confidence: 0.55 }
		: { status: "unknown", source: "unknown", confidence: 0.3 };
}

function isPreferredSameMachineCandidate(next: WorkerPlanItem, prev: WorkerPlanItem): boolean {
	if (next.modified_at !== prev.modified_at) {
		return next.modified_at > prev.modified_at;
	}
	return next.open_tasks > prev.open_tasks;
}

function pickPrimaryMachine(
	machines: GroupedPlanMachine[],
	localMachineId?: string,
): GroupedPlanMachine {
	const first = machines[0];
	if (!first) {
		throw new Error("pickPrimaryMachine called with an empty machines list");
	}
	const uncommitted = machines.filter((m) => !m.committed);
	if (uncommitted.length > 0) {
		const localUncommitted = localMachineId
			? uncommitted.find((m) => m.machineId === localMachineId)
			: undefined;
		if (localUncommitted) return localUncommitted;
		return uncommitted.reduce((best, cur) => {
			if (cur.modifiedAt !== best.modifiedAt) {
				return cur.modifiedAt > best.modifiedAt ? cur : best;
			}
			return cur.openTasks > best.openTasks ? cur : best;
		});
	}

	const localEntry = localMachineId
		? machines.find((m) => m.machineId === localMachineId)
		: undefined;
	if (localEntry) return localEntry;

	return machines.reduce((best, cur) => {
		if (cur.openTasks !== best.openTasks) {
			return cur.openTasks > best.openTasks ? cur : best;
		}
		return cur.modifiedAt > best.modifiedAt ? cur : best;
	});
}

function rolePriority(role: string): number {
	if (role === "plan") return 3;
	if (role === "spec") return 2;
	return 1;
}

export function groupPlansAcrossMachines(
	plans: WorkerPlanItem[],
	options: GroupPlansOptions = {},
): GroupedPlanItem[] {
	const { machineDisplayNames, localMachineId, staleDays = 30 } = options;
	const nowSecs = options.nowSecs ?? Math.floor(Date.now() / 1000);
	const pathBuckets = new Map<string, Map<string, PlanBucketEntry>>();

	for (const plan of plans) {
		const wtSuffix = plan.source_worktree ? `@@${plan.source_branch ?? plan.source_worktree}` : "";
		const key = `${planGroupKey(plan.repo_key, plan.path)}${wtSuffix}`;
		let byMachine = pathBuckets.get(key);
		if (!byMachine) {
			byMachine = new Map<string, PlanBucketEntry>();
			pathBuckets.set(key, byMachine);
		}
		const existing = byMachine.get(plan.machine_id);
		if (!existing || isPreferredSameMachineCandidate(plan, existing.plan)) {
			byMachine.set(plan.machine_id, {
				plan,
				displayPath: toDisplayPath(plan.path),
			});
		}
	}

	// Group -plan / -spec / -handoff families in the same repo (skipping worktree-only copies)
	const familyBuckets = new Map<string, PlanBucketEntry[][]>();
	for (const byMachine of pathBuckets.values()) {
		const entries = Array.from(byMachine.values());
		const sample = entries[0]?.plan;
		if (!sample) continue;
		const fam = extractLocalPlanFamily(sample.path);
		const slug = sample.family_slug || fam.slug;
		const fKey = sample.source_worktree
			? `${planGroupKey(sample.repo_key, sample.path)}@@${sample.source_worktree}`
			: `${sample.repo_key.trim().toLowerCase()}::family::${slug}`;
		const list = familyBuckets.get(fKey) ?? [];
		list.push(entries);
		familyBuckets.set(fKey, list);
	}

	const grouped: GroupedPlanItem[] = [];
	for (const [fKey, memberLists] of familyBuckets.entries()) {
		// Choose the primary member list (-plan > -spec > -handoff, newest mtime)
		const primaryMemberList = memberLists.reduce((best, cur) => {
			const bSample = best[0]?.plan;
			const cSample = cur[0]?.plan;
			if (!bSample) return cur;
			if (!cSample) return best;
			const br = rolePriority(extractLocalPlanFamily(bSample.path).role);
			const cr = rolePriority(extractLocalPlanFamily(cSample.path).role);
			if (cr !== br) return cr > br ? cur : best;
			const bMax = Math.max(...best.map((e) => e.plan.modified_at));
			const cMax = Math.max(...cur.map((e) => e.plan.modified_at));
			return cMax > bMax ? cur : best;
		});

		const machines: GroupedPlanMachine[] = primaryMemberList.map(({ plan }) => ({
			machineId: plan.machine_id,
			displayName: machineDisplayNames?.get(plan.machine_id) ?? plan.machine_id,
			openTasks: plan.open_tasks,
			doneTasks: plan.done_tasks,
			modifiedAt: plan.modified_at,
			committed: plan.committed,
			title: plan.title,
		}));

		machines.sort((a, b) => {
			if (localMachineId) {
				const aLocal = a.machineId === localMachineId;
				const bLocal = b.machineId === localMachineId;
				if (aLocal !== bLocal) return aLocal ? -1 : 1;
			}
			const byDisplay = compareByName(a.displayName, b.displayName);
			if (byDisplay !== 0) return byDisplay;
			return compareByName(a.machineId, b.machineId);
		});

		const primary = pickPrimaryMachine(machines, localMachineId);
		const primaryBucket =
			primaryMemberList.find((e) => e.plan.machine_id === primary.machineId) ??
			primaryMemberList[0];
		if (!primaryBucket) continue;

		const allEntries = memberLists.flat();
		const firstNonNullTitle =
			primary.title ?? allEntries.find((e) => e.plan.title !== null)?.plan.title ?? null;

		let openTasks = 0;
		let doneTasks = 0;
		let partialTasks = 0;
		let modifiedAt = 0;
		let pinned = false;
		let isHandoff = primaryBucket.plan.is_handoff;
		let hasUncommitted = false;
		let allUncommitted = true;
		let plansTruncated = false;

		for (const { plan } of primaryMemberList) {
			if (plan.open_tasks > openTasks) openTasks = plan.open_tasks;
			if (plan.done_tasks > doneTasks) doneTasks = plan.done_tasks;
			if ((plan.partial_tasks ?? 0) > partialTasks) partialTasks = plan.partial_tasks ?? 0;
		}
		for (const { plan } of allEntries) {
			if (plan.modified_at > modifiedAt) modifiedAt = plan.modified_at;
			if (plan.pinned) pinned = true;
			if (!plan.committed) hasUncommitted = true;
			else allUncommitted = false;
			if (plan.plans_truncated) plansTruncated = true;
		}

		const familyMembers: WorkerPlanFamilyMember[] =
			primaryBucket.plan.family_members && primaryBucket.plan.family_members.length > 0
				? primaryBucket.plan.family_members
				: memberLists
						.map((entries) => {
							const rep = entries[0];
							if (!rep) return null;
							return {
								path: rep.displayPath,
								role: extractLocalPlanFamily(rep.plan.path).role,
								title: rep.plan.title,
								open_tasks: Math.max(...entries.map((e) => e.plan.open_tasks)),
								done_tasks: Math.max(...entries.map((e) => e.plan.done_tasks)),
								modified_at: Math.max(...entries.map((e) => e.plan.modified_at)),
								committed: entries.every((e) => e.plan.committed),
							};
						})
						.filter((m): m is WorkerPlanFamilyMember => m !== null)
						.sort(
							(a, b) => rolePriority(b.role) - rolePriority(a.role) || a.path.localeCompare(b.path),
						);

		if (familyMembers.some((m) => m.role === "plan")) {
			isHandoff = false;
		}

		const countsDiffer =
			machines.length > 1 &&
			machines.some((m) => m.openTasks !== primary.openTasks || m.doneTasks !== primary.doneTasks);

		const resolvedStatus = resolvePlanStatusFallback(primaryBucket.plan, nowSecs, staleDays);
		const famInfo = extractLocalPlanFamily(primaryBucket.plan.path);
		const phaseRollup = resolveLocalPhaseRollup(primaryBucket.plan, resolvedStatus.status);
		const fmTags = primaryBucket.plan.frontmatter_tags ?? [];
		const kwTags = primaryBucket.plan.keyword_tags ?? [];
		const resolvedTags =
			primaryBucket.plan.tags && primaryBucket.plan.tags.length > 0
				? primaryBucket.plan.tags
				: fmTags.length > 0
					? fmTags
					: kwTags;
		const resolvedTagSource =
			primaryBucket.plan.tag_source ??
			(fmTags.length > 0 ? "frontmatter" : kwTags.length > 0 ? "keyword" : "none");
		const resolvedNeedsReview =
			primaryBucket.plan.needs_review ??
			(fmTags.length === 0 && !isHandoff && Boolean(firstNonNullTitle));

		grouped.push({
			groupKey:
				memberLists.length > 1
					? fKey
					: planGroupKey(primaryBucket.plan.repo_key, primaryBucket.plan.path),
			repoKey: primaryBucket.plan.repo_key,
			repoName: primaryBucket.plan.repo_name,
			path: primaryBucket.displayPath,
			title: firstNonNullTitle,
			pinned,
			isHandoff,
			openTasks,
			doneTasks,
			partialTasks,
			modifiedAt,
			hasUncommitted,
			allUncommitted,
			countsDiffer,
			primaryMachineId: primary.machineId,
			machines,
			status: resolvedStatus.status,
			statusSource: resolvedStatus.source,
			statusConfidence: resolvedStatus.confidence,
			frontmatterStatus: primaryBucket.plan.frontmatter_status ?? null,
			sourceBranch: primaryBucket.plan.source_branch ?? null,
			sourceWorktree: primaryBucket.plan.source_worktree ?? null,
			familySlug: primaryBucket.plan.family_slug ?? famInfo.slug,
			familyMembers,
			plansTruncated,
			...phaseRollup,
			tags: resolvedTags,
			tagSource: resolvedTagSource,
			needsReview: resolvedNeedsReview,
			openTaskItems: primaryBucket.plan.open_task_items ?? [],
		});
	}

	grouped.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.openTasks !== b.openTasks) return b.openTasks - a.openTasks;
		if (a.modifiedAt !== b.modifiedAt) return b.modifiedAt - a.modifiedAt;
		const byRepo = compareByName(a.repoName, b.repoName);
		if (byRepo !== 0) return byRepo;
		return compareByName(a.path, b.path);
	});

	return grouped;
}

export function suggestTriageAction(group: GroupedPlanItem): WritablePlanStatus {
	if (group.status === "done") return "done";
	if (group.status === "stale") return "parked";
	if (group.status === "active") return "active";
	return "parked";
}

function triagePriority(status: PlanStatus): number {
	switch (status) {
		case "done":
			return 0;
		case "stale":
			return 1;
		case "unknown":
			return 2;
		case "active":
			return 3;
		default:
			return 4;
	}
}

export function buildTriageQueue(groups: GroupedPlanItem[]): GroupedPlanItem[] {
	return groups
		.filter((g) => !g.frontmatterStatus && g.status !== "reference" && !g.isHandoff)
		.sort((a, b) => {
			const pa = triagePriority(a.status);
			const pb = triagePriority(b.status);
			if (pa !== pb) return pa - pb;
			if (a.modifiedAt !== b.modifiedAt) return a.modifiedAt - b.modifiedAt;
			return compareByName(a.repoName, b.repoName);
		});
}

export const CLOSED_PLAN_STATUSES: ReadonlySet<PlanStatus> = new Set([
	"done",
	"dropped",
	"parked",
	"superseded",
]);

export function isClosedPlanStatus(status: string | null | undefined): boolean {
	if (!status) return false;
	return CLOSED_PLAN_STATUSES.has(status.trim().toLowerCase() as PlanStatus);
}

function repoKeyForCount(machineId: string, repo: RepoRow): string {
	const explicit = repo.repoKey?.trim().toLowerCase();
	if (explicit) return explicit;
	return `local:${machineId}:${repo.localPath ?? repo.name}`;
}

export function countDistinctOpenPlans(
	compareMachines: MachineReposInput[],
	fallbackRepos: RepoRow[],
): number {
	const keys = new Set<string>();

	if (compareMachines.length > 0) {
		for (const machine of compareMachines) {
			for (const repo of machine.repos) {
				const repoKey = repoKeyForCount(machine.machineId, repo);
				for (const plan of repo.plans ?? []) {
					if (
						!plan.is_handoff &&
						plan.open_tasks > 0 &&
						!isClosedPlanStatus(plan.frontmatter_status)
					) {
						keys.add(planGroupKey(repoKey, plan.path));
					}
				}
			}
		}
		return keys.size;
	}

	for (const repo of fallbackRepos) {
		const repoKey = repoKeyForCount("local", repo);
		for (const plan of repo.plans ?? []) {
			if (!plan.is_handoff && plan.open_tasks > 0 && !isClosedPlanStatus(plan.frontmatter_status)) {
				keys.add(planGroupKey(repoKey, plan.path));
			}
		}
	}
	return keys.size;
}

export function countNeedsCheckPlans(
	compareMachines: MachineReposInput[],
	fallbackRepos: RepoRow[],
): number {
	const seen = new Set<string>();
	const repos =
		compareMachines.length > 0 ? compareMachines.flatMap((m) => m.repos) : fallbackRepos;
	for (const repo of repos) {
		const repoKey = (repo.repoKey ?? repo.localPath ?? repo.name).toLowerCase();
		for (const plan of repo.plans ?? []) {
			if (plan.is_handoff || isClosedPlanStatus(plan.frontmatter_status)) continue;
			if (!plan.frontmatter_status && (plan.open_tasks > 0 || plan.done_tasks > 0)) {
				seen.add(planGroupKey(repoKey, plan.path));
			}
		}
	}
	return seen.size;
}
