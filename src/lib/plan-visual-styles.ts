import type { VisualPlanStatus } from "@/lib/plan-visual-model";

export function stageStatusLabel(status: VisualPlanStatus): string {
	switch (status) {
		case "complete":
			return "Complete";
		case "in_progress":
			return "In progress";
		case "deferred":
			return "Deferred";
		case "ignored":
			return "Skipped";
		default:
			return "Remaining";
	}
}

export function stageStatusBadgeClasses(status: VisualPlanStatus): string {
	switch (status) {
		case "complete":
			return "border-[var(--success)]/40 bg-[var(--success)]/12 text-[var(--success)]";
		case "in_progress":
			return "border-[var(--accent-dim)] bg-[var(--accent)]/14 text-[var(--accent-ink)]";
		case "deferred":
		case "ignored":
			return "border-[var(--line)] bg-[var(--well)] text-[var(--text-3)]";
		default:
			return "border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]";
	}
}

export function stageBarFillClasses(status: VisualPlanStatus): string {
	switch (status) {
		case "complete":
			return "bg-[var(--success)]";
		case "in_progress":
			return "bg-[var(--accent)]";
		case "deferred":
		case "ignored":
			return "bg-[var(--text-3)]/40";
		default:
			return "bg-[var(--warning)]/60";
	}
}

export function stageRingStrokeVar(status: VisualPlanStatus, percent: number): string {
	if (status === "complete" || percent >= 100) return "var(--success)";
	if (status === "in_progress" || percent > 0) return "var(--accent)";
	if (status === "deferred" || status === "ignored") return "var(--text-3)";
	return "var(--warning)";
}
