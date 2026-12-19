import type { GroupedPlanItem } from "@/types/plans";

export function buildPlanAuditTitle(group: GroupedPlanItem): string {
	const label = group.title?.trim() || group.path;
	return `Audit plan: ${label}`.slice(0, 120);
}

export function buildPlanAuditPrompt(group: GroupedPlanItem): string {
	const totalTasks = group.openTasks + group.doneTasks;
	const confidencePct = Math.round(group.statusConfidence * 100);
	const lines: string[] = [
		`Audit the Markdown plan file \`${group.path}\` in \`${group.repoName}\` against the current codebase.`,
		"",
		"## Plan Snapshot (from RepoTracker)",
		`- **Title:** ${group.title ?? "(untitled)"}`,
		`- **Path:** \`${group.path}\``,
		`- **Current status:** ${group.status} (source: ${group.statusSource}, confidence: ${confidencePct}%)`,
		`- **Frontmatter status:** ${group.frontmatterStatus ?? "(none)"}`,
		`- **Tasks:** ${group.doneTasks}/${totalTasks} done (${group.openTasks} open${group.partialTasks > 0 ? `, ${group.partialTasks} partial` : ""})`,
	];

	if (group.sourceBranch) {
		lines.push(`- **Source branch:** \`${group.sourceBranch}\``);
	}
	if (group.tags.length > 0) {
		lines.push(`- **Tags:** ${group.tags.join(", ")}`);
	}
	if (group.phaseCount > 0) {
		lines.push(
			`- **Phases:** ${group.completedPhases}/${group.phaseCount} complete${group.currentPhase ? ` (current: ${group.currentPhase.label} ${group.currentPhase.title})` : ""}`,
		);
	}

	if (group.openTaskItems.length > 0) {
		lines.push("", "## Sample Open Tasks Detected");
		for (const item of group.openTaskItems.slice(0, 10)) {
			lines.push(`- [ ] ${item}`);
		}
	}

	lines.push(
		"",
		"## Audit Instructions",
		`1. Read \`${group.path}\` in full.`,
		"2. Check the current repository files and recent git history (`git log`, relevant modules/tests) to verify what has already been implemented, what is partially done, what is still open, and what is obsolete or superseded.",
		"3. Present a concise audit summary citing specific files or commits for each finding:",
		"   - Already completed items (still unchecked in the plan)",
		"   - Genuinely remaining work",
		"   - Stale, superseded, or dropped items",
		"4. Recommend exact updates to YAML frontmatter (`status: active | done | parked | superseded | dropped`) and task checkboxes (`- [x]` / `- [ ]`). Ask before editing the plan file unless I tell you to apply the updates.",
	);

	return lines.join("\n");
}
