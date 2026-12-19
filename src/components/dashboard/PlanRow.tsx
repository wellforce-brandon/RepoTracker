import { IconChecklist, IconCircleCheck, IconFileText, IconServer } from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { GroupedPlanItem, GroupedPlanMachine } from "@/types/plans";

interface PlanRowProps {
	group: GroupedPlanItem;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
}

function formatPlanDate(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleDateString();
}

function buildMachineTooltip(m: GroupedPlanMachine): string {
	const parts = [
		`${m.openTasks} open`,
		`${m.doneTasks} done`,
		m.committed ? "committed" : "uncommitted",
	];
	const date = formatPlanDate(m.modifiedAt);
	if (date) parts.push(`updated ${date}`);
	return `${m.displayName}: ${parts.join(", ")}. Click to open repo.`;
}

export function PlanRow({ group, onSelectPlanRepo }: PlanRowProps) {
	const openPrimary = () => onSelectPlanRepo(group.primaryMachineId, group.repoKey);

	return (
		<div className="flex w-full items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40">
			<div className="min-w-0 flex-1 space-y-1">
				<div className="flex flex-wrap items-center gap-2">
					<button
						type="button"
						onClick={openPrimary}
						className="inline-flex min-w-0 items-center gap-2 text-left hover:underline"
					>
						<IconFileText size={14} className="shrink-0 text-primary" />
						<span className="truncate text-sm font-medium text-foreground">
							{group.title ?? "(title redacted)"}
						</span>
					</button>
					<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
						{group.repoName}
					</span>
					{group.machines.map((m) => (
						<button
							key={m.machineId}
							type="button"
							title={buildMachineTooltip(m)}
							onClick={() => onSelectPlanRepo(m.machineId, group.repoKey)}
							className={cn(
								"inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors",
								group.machines.length > 1 && !m.committed
									? "bg-warning/20 text-warning hover:bg-warning/30"
									: "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
							)}
						>
							<IconServer size={10} />
							<span>{m.displayName}</span>
							{group.countsDiffer && <span className="font-mono">({m.openTasks})</span>}
						</button>
					))}
					{group.hasUncommitted && (
						<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] font-medium text-warning">
							uncommitted
						</span>
					)}
					{group.isHandoff && (
						<span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
							handoff
						</span>
					)}
				</div>
				<button
					type="button"
					onClick={openPrimary}
					className="block max-w-full truncate text-left font-mono text-[11px] text-muted-foreground hover:text-foreground"
				>
					{group.path}
				</button>
			</div>

			<button
				type="button"
				onClick={openPrimary}
				className="flex shrink-0 flex-col items-end gap-1 text-right"
			>
				<div className="flex items-center gap-1.5 text-xs">
					{group.openTasks > 0 ? (
						<span className="inline-flex items-center gap-1 rounded bg-warning/20 px-2 py-0.5 font-mono text-[11px] font-medium text-warning">
							<IconChecklist size={12} />
							{group.openTasks} open
						</span>
					) : (
						<span className="inline-flex items-center gap-1 rounded bg-success/15 px-2 py-0.5 font-mono text-[11px] text-success">
							<IconCircleCheck size={12} />
							{group.doneTasks > 0 ? `${group.doneTasks} done` : "0 open"}
						</span>
					)}
				</div>
				<span className="text-[11px] text-muted-foreground">
					{formatPlanDate(group.modifiedAt)}
				</span>
			</button>
		</div>
	);
}
