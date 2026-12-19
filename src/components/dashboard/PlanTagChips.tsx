import { IconGitMerge, IconPencil, IconTag } from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { PlanStatus } from "@/types/cleanup";
import type { GroupedPlanItem, GroupedPlanMachine } from "@/types/plans";
import type { OverlapCluster } from "@/types/tags";

const STATUS_PILL_MAP: Record<string, string> = {
	done: "bg-success/15 text-success border-success/35",
	active: "bg-primary/15 text-primary border-primary/35",
	stale: "bg-warning/20 text-warning border-warning/40",
	dropped: "bg-destructive/15 text-destructive border-destructive/35",
	superseded: "bg-destructive/15 text-destructive border-destructive/35",
	parked: "bg-muted text-muted-foreground border-border",
	reference: "bg-accent/50 text-accent-foreground border-border",
};

export function statusPillClasses(status: PlanStatus): string {
	return STATUS_PILL_MAP[status] ?? "bg-muted/70 text-muted-foreground border-border";
}

export function formatPlanDate(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleDateString();
}

export function buildMachineTooltip(m: GroupedPlanMachine): string {
	const parts = [
		`${m.openTasks} open`,
		`${m.doneTasks} done`,
		m.committed ? "committed" : "uncommitted",
	];
	const date = formatPlanDate(m.modifiedAt);
	if (date) parts.push(`updated ${date}`);
	return `${m.displayName}: ${parts.join(", ")}. Click to open repo.`;
}

interface PlanTagChipsProps {
	group: GroupedPlanItem;
	canWriteLocal: boolean;
	overlapCluster?: OverlapCluster | null;
	onClickTag?: (tag: string) => void;
	onRequestWriteTags?: (group: GroupedPlanItem) => void;
	onOpenOverlap?: (cluster: OverlapCluster) => void;
}

export function PlanTagChips({
	group,
	canWriteLocal,
	overlapCluster,
	onClickTag,
	onRequestWriteTags,
	onOpenOverlap,
}: PlanTagChipsProps) {
	const hasAnything =
		group.tags.length > 0 || group.needsReview || Boolean(overlapCluster) || canWriteLocal;
	if (!hasAnything) return null;

	return (
		<div className="flex flex-wrap items-center gap-1 pt-0.5">
			{group.tags.map((tag) => (
				<button
					key={tag}
					type="button"
					onClick={() => onClickTag?.(tag)}
					title={`Topic tag (${group.tagSource}). Click to filter.`}
					className={cn(
						"inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-medium transition-colors",
						group.tagSource === "frontmatter" || group.tagSource === "manual"
							? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
							: "border-border bg-muted/60 text-muted-foreground hover:text-foreground",
					)}
				>
					<IconTag size={9} />
					{tag}
				</button>
			))}
			{group.needsReview && (
				<span className="rounded-full border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning">
					needs review
				</span>
			)}
			{overlapCluster && onOpenOverlap && (
				<button
					type="button"
					onClick={() => onOpenOverlap(overlapCluster)}
					className={cn(
						"inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
						overlapCluster.badge === "Likely superseded"
							? "border-destructive/40 bg-destructive/15 text-destructive hover:bg-destructive/25"
							: "border-warning/45 bg-warning/15 text-warning hover:bg-warning/25",
					)}
				>
					<IconGitMerge size={10} />
					{overlapCluster.badge} ({Math.round(overlapCluster.max_similarity * 100)}%)
				</button>
			)}
			{canWriteLocal && onRequestWriteTags && group.tags.length > 0 && (
				<button
					type="button"
					onClick={() => onRequestWriteTags(group)}
					title="Write tags into this plan's YAML frontmatter (desktop confirmed)"
					className="inline-flex items-center gap-0.5 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
				>
					<IconPencil size={9} />
					Write tags
				</button>
			)}
		</div>
	);
}
