export interface WorkerTagItem {
	tag_slug: string;
	label: string;
	kind: string;
	parent_slug?: string | null;
	plan_count: number;
}

export interface WorkerMergeSuggestion {
	from_slug: string;
	to_slug: string;
	reason: string;
}

export interface WorkerTagsResponse {
	taxonomy_version: number;
	max_categories: number;
	max_subtopics_per_category: number;
	categories: WorkerTagItem[];
	subtopics: WorkerTagItem[];
	merge_suggestions: WorkerMergeSuggestion[];
}

export interface WorkerTagProposal {
	proposal_id: string;
	normalized_slug: string;
	label: string;
	kind: string;
	parent_slug?: string | null;
	reason?: string | null;
	proposed_by_model?: string | null;
	plan_count: number;
	status: string;
	mapped_to_slug?: string | null;
}

export interface WorkerTagProposalsResponse {
	taxonomy_version: number;
	proposals: WorkerTagProposal[];
}

export interface PlanTagsWriteOutcome {
	path: string;
	tags: string[];
	added_frontmatter: boolean;
}

export interface PlanMergeOutcome {
	source_path: string;
	target_path: string;
	appended_count: number;
	marked_source_superseded: boolean;
}

export interface OverlapPlanMember {
	plan_key: string;
	repo_key: string;
	repo_name: string;
	path: string;
	title: string | null;
	modified_at: number;
	open_tasks: number;
	done_tasks: number;
	status: string;
	open_task_items: string[];
	phases: Array<{ id: string; label: string; title: string }>;
}

export interface OverlapPairItem {
	plan_a_key: string;
	plan_b_key: string;
	relationship: string;
	similarity: number;
	reason?: string | null;
	source: string;
	matched_phases?: Array<{ phase_a: string; phase_b: string; similarity: number }>;
}

export interface OverlapCluster {
	cluster_id: string;
	badge: "Likely superseded" | "Potential overlap";
	max_similarity: number;
	members: OverlapPlanMember[];
	pairs: OverlapPairItem[];
}

export interface WorkerOverlapsResponse {
	cluster_count: number;
	pair_count: number;
	clusters: OverlapCluster[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
	return typeof v === "string";
}

function isNumber(v: unknown): v is number {
	return typeof v === "number" && Number.isFinite(v);
}

function isBoolean(v: unknown): v is boolean {
	return typeof v === "boolean";
}

export function isWorkerTagsResponse(v: unknown): v is WorkerTagsResponse {
	if (!isRecord(v)) return false;
	return (
		isNumber(v.taxonomy_version) &&
		isNumber(v.max_categories) &&
		isNumber(v.max_subtopics_per_category) &&
		Array.isArray(v.categories) &&
		Array.isArray(v.subtopics) &&
		Array.isArray(v.merge_suggestions)
	);
}

export function isWorkerTagProposalsResponse(v: unknown): v is WorkerTagProposalsResponse {
	if (!isRecord(v)) return false;
	return isNumber(v.taxonomy_version) && Array.isArray(v.proposals);
}

export function isPlanTagsWriteOutcome(v: unknown): v is PlanTagsWriteOutcome {
	if (!isRecord(v)) return false;
	return (
		isString(v.path) &&
		Array.isArray(v.tags) &&
		v.tags.every(isString) &&
		isBoolean(v.added_frontmatter)
	);
}

export function isPlanMergeOutcome(v: unknown): v is PlanMergeOutcome {
	if (!isRecord(v)) return false;
	return (
		isString(v.source_path) &&
		isString(v.target_path) &&
		isNumber(v.appended_count) &&
		isBoolean(v.marked_source_superseded)
	);
}

export function isWorkerOverlapsResponse(v: unknown): v is WorkerOverlapsResponse {
	if (!isRecord(v)) return false;
	return isNumber(v.cluster_count) && isNumber(v.pair_count) && Array.isArray(v.clusters);
}
