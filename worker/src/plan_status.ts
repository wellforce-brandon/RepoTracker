import type {
	MergedPullRequestRow,
	PlanEntry,
	PlanFamilyRole,
	PlanStatus,
	PlanStatusSource,
	RepoState,
} from "./types";

const DAY_SECS = 86400;
const DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}[-_]/;
const VERSION_TOKEN_RE = /\bv?(\d+\.\d+(?:\.\d+){0,2})\b/gi;
const ISSUE_PR_RE = /#(\d{1,7})\b/g;

const STOP_WORDS = new Set([
	"the",
	"and",
	"for",
	"with",
	"from",
	"into",
	"that",
	"this",
	"plan",
	"spec",
	"handoff",
	"phase",
	"step",
	"repotracker",
	"feature",
	"update",
	"add",
	"fix",
]);

export interface PlanInferenceResult {
	status: PlanStatus;
	status_source: PlanStatusSource;
	status_confidence: number;
	linked_branch: string | null;
	linked_pr: number | null;
}

export interface PlanFamilyInfo {
	family_slug: string;
	role: PlanFamilyRole;
	has_explicit_suffix: boolean;
}

export function extractPlanFamily(path: string): PlanFamilyInfo {
	const norm = path.replace(/\\/g, "/").trim().toLowerCase();
	const filename = norm.split("/").pop() ?? norm;
	const stem = filename.replace(/\.md$/i, "");

	let role: PlanFamilyRole = "plan";
	let base = stem;
	let hasExplicitSuffix = false;

	if (stem.endsWith("-handoff") || stem === "handoff") {
		role = "handoff";
		base = stem.replace(/-handoff$/, "");
		hasExplicitSuffix = true;
	} else if (stem.endsWith("-spec")) {
		role = "spec";
		base = stem.replace(/-spec$/, "");
		hasExplicitSuffix = true;
	} else if (stem.endsWith("-plan")) {
		role = "plan";
		base = stem.replace(/-plan$/, "");
		hasExplicitSuffix = true;
	} else if (
		norm.includes("/handoffs/") ||
		norm.startsWith("tasks/handoffs/") ||
		norm.startsWith("plans/handoffs/")
	) {
		role = "handoff";
	}

	const withoutDate = base.replace(DATE_PREFIX_RE, "");
	const slug = (withoutDate || base)
		.replace(/[_\s]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
	return {
		family_slug: slug || stem,
		role,
		has_explicit_suffix: hasExplicitSuffix,
	};
}

function normalizeStatusToken(raw: string | null | undefined): PlanStatus | null {
	if (!raw) return null;
	const v = raw.trim().toLowerCase();
	switch (v) {
		case "active":
		case "done":
		case "dropped":
		case "parked":
		case "superseded":
		case "stale":
		case "reference":
			return v;
		default:
			return null;
	}
}

function isReferenceDocPath(plan: PlanEntry): boolean {
	const lower = plan.path.replace(/\\/g, "/").toLowerCase();
	if (plan.is_handoff) return true;
	if (
		lower.includes("/research/") ||
		lower.includes("/design/") ||
		lower.includes("/handoffs/") ||
		lower.includes("/notes/") ||
		lower.endsWith("/handoff.md") ||
		lower.endsWith("-handoff.md") ||
		lower.endsWith("-research.md") ||
		lower.endsWith("-design.md")
	) {
		return true;
	}
	return false;
}

function tokenizeDistinctive(text: string): Set<string> {
	const out = new Set<string>();
	for (const tok of text.toLowerCase().split(/[^a-z0-9]+/)) {
		if (tok.length >= 3 && !STOP_WORDS.has(tok) && !/^\d+$/.test(tok)) {
			out.add(tok);
		}
	}
	return out;
}

function extractVersions(text: string): string[] {
	const found: string[] = [];
	for (const m of text.matchAll(VERSION_TOKEN_RE)) {
		const ver = m[1];
		if (ver) found.push(ver);
	}
	return found;
}

function versionMatchesChangelog(planVersion: string, changelogVersions: string[]): boolean {
	const pv = planVersion.toLowerCase();
	for (const cvRaw of changelogVersions) {
		const cv = cvRaw.toLowerCase();
		if (cv === pv || cv.startsWith(`${pv}.`) || pv.startsWith(`${cv}.`)) {
			return true;
		}
	}
	return false;
}

function matchesChangelog(plan: PlanEntry, repo: RepoState): boolean {
	const versions = repo.changelog_versions ?? [];
	const titles = repo.changelog_titles ?? [];
	if (versions.length === 0 && titles.length === 0) return false;

	const searchText = `${plan.path} ${plan.title ?? ""}`;
	const planVersions = extractVersions(searchText);
	for (const pv of planVersions) {
		if (versionMatchesChangelog(pv, versions)) {
			return true;
		}
	}

	// Foundation / Phase 1 style plans when a repo already has shipped releases and matching changelog entry
	const lowerText = searchText.toLowerCase();
	if (
		(lowerText.includes("foundation-phase") ||
			(lowerText.includes("phase 1") && lowerText.includes("foundation"))) &&
		versions.length > 0
	) {
		return true;
	}

	// Distinctive keyword overlap between plan slug/title and shipped CHANGELOG bold titles
	const family = extractPlanFamily(plan.path);
	const planTokens = tokenizeDistinctive(`${family.family_slug} ${plan.title ?? ""}`);
	if (planTokens.size < 2) return false;

	for (const clTitle of titles) {
		const clTokens = tokenizeDistinctive(clTitle);
		let shared = 0;
		for (const t of planTokens) {
			if (clTokens.has(t)) shared++;
		}
		if (shared >= 3 || (shared >= 2 && shared / Math.min(planTokens.size, clTokens.size) >= 0.66)) {
			return true;
		}
	}
	return false;
}

function normalizeBranchSlug(branchName: string): string {
	return branchName
		.trim()
		.toLowerCase()
		.replace(/^(feat|feature|fix|chore|plan|docs|refactor|claude|codex|agent)\//, "")
		.replace(/[_\s/]+/g, "-");
}

function matchBranch(plan: PlanEntry, repo: RepoState): { name: string; merged: boolean } | null {
	const explicit = plan.frontmatter_branch?.trim() || plan.source_branch?.trim() || null;
	if (explicit) {
		const exact = repo.branches.find((b) => b.name.toLowerCase() === explicit.toLowerCase());
		if (exact) return { name: exact.name, merged: exact.merged };
		return { name: explicit, merged: false };
	}

	const family = extractPlanFamily(plan.path);
	const slug = family.family_slug;
	if (slug.length < 5) return null;

	for (const b of repo.branches) {
		if (b.name === repo.default_branch) continue;
		const bSlug = normalizeBranchSlug(b.name);
		if (bSlug.length >= 5 && (bSlug === slug || bSlug.includes(slug) || slug.includes(bSlug))) {
			return { name: b.name, merged: b.merged };
		}
	}
	return null;
}

function matchMergedPr(
	plan: PlanEntry,
	linkedBranch: string | null,
	mergedPrs: MergedPullRequestRow[],
): MergedPullRequestRow | null {
	if (mergedPrs.length === 0) return null;
	const searchText = `${plan.path} ${plan.title ?? ""}`;

	// 1. Explicit PR number `#123` in plan title/path
	for (const m of searchText.matchAll(ISSUE_PR_RE)) {
		const num = Number.parseInt(m[1] ?? "", 10);
		if (Number.isFinite(num)) {
			const hit = mergedPrs.find((p) => p.pr_number === num);
			if (hit) return hit;
		}
	}

	// 2. Branch name match
	if (linkedBranch) {
		const lb = linkedBranch.toLowerCase();
		const byBranch = mergedPrs.find((p) => p.head_ref_name && p.head_ref_name.toLowerCase() === lb);
		if (byBranch) return byBranch;
	}

	// 3. Slug-to-branch or slug-to-title match
	const family = extractPlanFamily(plan.path);
	const slug = family.family_slug;
	if (slug.length >= 6) {
		const bySlugBranch = mergedPrs.find((p) => {
			if (!p.head_ref_name) return false;
			const bSlug = normalizeBranchSlug(p.head_ref_name);
			return bSlug === slug || bSlug.includes(slug);
		});
		if (bySlugBranch) return bySlugBranch;
	}

	return null;
}

export function inferPlanStatus(
	plan: PlanEntry,
	repo: RepoState,
	mergedPrs: MergedPullRequestRow[],
	nowSecs: number,
	staleDays = 30,
): PlanInferenceResult {
	const branchMatch = matchBranch(plan, repo);
	const linkedBranch = branchMatch?.name ?? null;
	const mergedPrMatch = matchMergedPr(plan, linkedBranch, mergedPrs);
	const linkedPr = mergedPrMatch?.pr_number ?? null;

	// 1. Explicit frontmatter status always wins
	const fmStatus = normalizeStatusToken(plan.frontmatter_status);
	if (fmStatus) {
		return {
			status: fmStatus,
			status_source: "frontmatter",
			status_confidence: 1.0,
			linked_branch: linkedBranch,
			linked_pr: linkedPr,
		};
	}

	// 2. Explicit Status: line in body
	const bodyStatus = normalizeStatusToken(plan.body_status);
	if (bodyStatus) {
		return {
			status: bodyStatus,
			status_source: "status_line",
			status_confidence: 0.9,
			linked_branch: linkedBranch,
			linked_pr: linkedPr,
		};
	}

	const partial = plan.partial_tasks ?? 0;
	const hasCheckboxes = plan.open_tasks > 0 || plan.done_tasks > 0 || partial > 0;

	// 3. Reference/research/handoff docs without checkboxes
	if (!hasCheckboxes && isReferenceDocPath(plan)) {
		return {
			status: "reference",
			status_source: "path",
			status_confidence: 0.75,
			linked_branch: linkedBranch,
			linked_pr: linkedPr,
		};
	}

	// 4. Merged PR evidence
	if (mergedPrMatch) {
		return {
			status: "done",
			status_source: "merged_pr",
			status_confidence: 0.85,
			linked_branch: linkedBranch,
			linked_pr: mergedPrMatch.pr_number,
		};
	}

	// 5. Merged branch evidence
	if (branchMatch?.merged) {
		return {
			status: "done",
			status_source: "merged_branch",
			status_confidence: 0.8,
			linked_branch: branchMatch.name,
			linked_pr: linkedPr,
		};
	}

	// 6. CHANGELOG evidence (shipped version or feature title)
	if (matchesChangelog(plan, repo)) {
		return {
			status: "done",
			status_source: "changelog",
			status_confidence: 0.85,
			linked_branch: linkedBranch,
			linked_pr: linkedPr,
		};
	}

	const ageSecs = plan.modified_at > 0 ? Math.max(0, nowSecs - plan.modified_at) : 0;
	const isStaleAge = plan.modified_at > 0 && ageSecs >= Math.max(1, staleDays) * DAY_SECS;

	// 7. Checkboxes
	if (hasCheckboxes) {
		if (plan.open_tasks === 0 && partial === 0 && plan.done_tasks > 0) {
			return {
				status: "done",
				status_source: "checkboxes",
				status_confidence: 0.85,
				linked_branch: linkedBranch,
				linked_pr: linkedPr,
			};
		}
		if (isStaleAge) {
			return {
				status: "stale",
				status_source: "age",
				status_confidence: 0.65,
				linked_branch: linkedBranch,
				linked_pr: linkedPr,
			};
		}
		return {
			status: "active",
			status_source: "checkboxes",
			status_confidence: 0.75,
			linked_branch: linkedBranch,
			linked_pr: linkedPr,
		};
	}

	// 8. No checkboxes or repo evidence
	if (isStaleAge) {
		return {
			status: "stale",
			status_source: "age",
			status_confidence: 0.55,
			linked_branch: linkedBranch,
			linked_pr: linkedPr,
		};
	}

	return {
		status: "unknown",
		status_source: "unknown",
		status_confidence: 0.3,
		linked_branch: linkedBranch,
		linked_pr: linkedPr,
	};
}

export function isBotPrAuthor(author: string): boolean {
	const norm = author.trim().toLowerCase();
	if (!norm) return false;
	return (
		norm.endsWith("[bot]") ||
		norm.endsWith("-bot") ||
		norm === "dependabot" ||
		norm === "app/dependabot" ||
		norm === "vercel" ||
		norm === "app/vercel" ||
		norm === "renovate" ||
		norm === "app/renovate" ||
		norm === "github-actions" ||
		norm === "codecov" ||
		norm === "snyk-bot"
	);
}

export function evaluateStalePlanAttention(
	machineId: string,
	repo: RepoState,
	nowSecs: number,
	stalePlanDays: number,
): Array<{
	item_key: string;
	kind: "stale_plan";
	machine_id: string;
	repo_key: string;
	ref_name: string | null;
	severity: number;
	age_secs: number;
	reason: string;
	computed_at: number;
}> {
	const plans = repo.plans ?? [];
	if (plans.length === 0 || stalePlanDays <= 0) return [];
	const cutoff = stalePlanDays * DAY_SECS;

	const stalePlans: Array<{ path: string; title: string; age: number }> = [];
	for (const plan of plans) {
		if (plan.is_handoff) continue;
		const inf = inferPlanStatus(plan, repo, [], nowSecs, stalePlanDays);
		if (inf.status !== "stale") continue;
		const hasOpenWork = plan.open_tasks > 0 || (plan.partial_tasks ?? 0) > 0;
		if (!hasOpenWork && plan.frontmatter_status !== "active") continue;
		const age = plan.modified_at > 0 ? Math.max(0, nowSecs - plan.modified_at) : 0;
		if (age >= cutoff) {
			stalePlans.push({
				path: plan.path,
				title: plan.title ?? plan.path,
				age,
			});
		}
	}

	if (stalePlans.length === 0) return [];
	if (stalePlans.length <= 5) {
		return stalePlans.map((p) => {
			const days = Math.floor(p.age / DAY_SECS);
			return {
				item_key: `stale_plan:${machineId}:${repo.repo_key}:${p.path}`,
				kind: "stale_plan" as const,
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: p.path,
				severity: days >= 90 ? 2 : 1,
				age_secs: p.age,
				reason: `Plan '${p.title}' has open items and has not been updated in ${days}d`,
				computed_at: nowSecs,
			};
		});
	}

	const maxAge = Math.max(...stalePlans.map((p) => p.age));
	const days = Math.floor(maxAge / DAY_SECS);
	return [
		{
			item_key: `stale_plan:${machineId}:${repo.repo_key}:summary`,
			kind: "stale_plan",
			machine_id: machineId,
			repo_key: repo.repo_key,
			ref_name: null,
			severity: days >= 90 ? 2 : 1,
			age_secs: maxAge,
			reason: `${stalePlans.length} stale plan(s) with open items (oldest ${days}d)`,
			computed_at: nowSecs,
		},
	];
}
