import {
	IconChecklist,
	IconCircleCheck,
	IconFileText,
	IconFolder,
	IconServer,
} from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { GroupedPlanItem, GroupedPlanMachine } from "@/types/plans";

export const PLANS_GRID_COLS =
	"sm:grid sm:grid-cols-[minmax(0,1fr)_155px_200px_104px] lg:grid-cols-[minmax(0,1fr)_180px_235px_112px] sm:items-center sm:gap-3";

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
		<div
			className={cn(
				"flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-muted/40",
				PLANS_GRID_COLS,
			)}
		>
			<div className="min-w-0 space-y-1">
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

			<div className="min-w-0">
				<button
					type="button"
					title={group.repoKey}
					onClick={openPrimary}
					className="inline-flex max-w-full items-center gap-1.5 rounded border border-border bg-muted/70 px-2 py-0.5 font-mono text-[11px] text-foreground/90 transition-colors hover:border-muted-foreground/50"
				>
					<IconFolder size={12} className="shrink-0 text-muted-foreground" />
					<span className="truncate">{group.repoName}</span>
				</button>
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				{group.machines.map((m) => {
					const warnUncommitted = group.machines.length > 1 && !m.committed;
					return (
						<button
							key={m.machineId}
							type="button"
							title={buildMachineTooltip(m)}
							onClick={() => onSelectPlanRepo(m.machineId, group.repoKey)}
							className={cn(
								"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
								warnUncommitted
									? "border-warning/45 bg-warning/15 text-warning hover:bg-warning/25"
									: "border-primary/35 bg-primary/10 text-accent-foreground hover:border-primary/60 hover:bg-primary/20",
							)}
						>
							<IconServer
								size={11}
								className={cn("shrink-0", warnUncommitted ? "text-warning" : "text-primary")}
							/>
							<span>{m.displayName}</span>
							{group.countsDiffer && <span className="font-mono">({m.openTasks})</span>}
						</button>
					);
				})}
			</div>

			<button
				type="button"
				onClick={openPrimary}
				className="flex shrink-0 flex-col items-start gap-1 sm:items-end sm:justify-self-end sm:text-right"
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
