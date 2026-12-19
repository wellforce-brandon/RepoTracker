import {
	IconArchive,
	IconCheck,
	IconChecklist,
	IconChevronDown,
	IconChevronRight,
	IconCircleCheck,
	IconFileText,
	IconFolder,
	IconGitBranch,
	IconServer,
	IconSparkles,
	IconTrash,
} from "@tabler/icons-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type { PlanStatus, WritablePlanStatus } from "@/types/cleanup";
import type { GroupedPlanItem, GroupedPlanMachine } from "@/types/plans";
import { PlanPhaseTree } from "./PlanPhaseTree";

export const PLANS_GRID_COLS =
	"sm:grid sm:grid-cols-[minmax(0,1fr)_150px_190px_138px] lg:grid-cols-[minmax(0,1fr)_170px_215px_165px] sm:items-center sm:gap-3";

interface PlanRowProps {
	group: GroupedPlanItem;
	localRepoPath: string | null;
	triageMode?: boolean;
	selected?: boolean;
	onToggleSelect?: (groupKey: string) => void;
	onRequestStatusUpdate?: (group: GroupedPlanItem, status: WritablePlanStatus) => void;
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

function statusPillClasses(status: PlanStatus): string {
	switch (status) {
		case "done":
			return "bg-success/15 text-success border-success/35";
		case "active":
			return "bg-primary/15 text-primary border-primary/35";
		case "stale":
			return "bg-warning/20 text-warning border-warning/40";
		case "dropped":
		case "superseded":
			return "bg-destructive/15 text-destructive border-destructive/35";
		case "parked":
			return "bg-muted text-muted-foreground border-border";
		case "reference":
			return "bg-accent/50 text-accent-foreground border-border";
		default:
			return "bg-muted/70 text-muted-foreground border-border";
	}
}

export function PlanRow({
	group,
	localRepoPath,
	triageMode = false,
	selected = false,
	onToggleSelect,
	onRequestStatusUpdate,
	onSelectPlanRepo,
}: PlanRowProps) {
	const [expanded, setExpanded] = useState(false);
	const openPrimary = () => onSelectPlanRepo(group.primaryMachineId, group.repoKey);
	const canWriteLocal = Boolean(localRepoPath && !group.sourceWorktree && onRequestStatusUpdate);
	const hasPhases = group.evaluatedPhases.length > 0;
	const companions = group.familyMembers.filter(
		(m) => m.path.toLowerCase() !== group.path.toLowerCase(),
	);
	const confidencePct = Math.round(group.statusConfidence * 100);
	const statusTitle = `Status: ${group.status} (${group.statusSource}, ${confidencePct}% confidence)`;

	return (
		<div
			className={cn("px-4 py-3 transition-colors hover:bg-muted/40", selected && "bg-primary/5")}
		>
			<div className={cn("flex flex-col gap-2", PLANS_GRID_COLS)}>
				<div className="min-w-0 space-y-1">
					<div className="flex flex-wrap items-center gap-1.5">
						{triageMode && onToggleSelect && (
							<input
								type="checkbox"
								aria-label={`Select ${group.title ?? group.path}`}
								disabled={!canWriteLocal}
								checked={selected}
								onChange={() => onToggleSelect(group.groupKey)}
								className="h-3.5 w-3.5 rounded border-border disabled:opacity-40"
							/>
						)}
						{hasPhases && (
							<button
								type="button"
								aria-label={expanded ? "Collapse phases" : "Expand phases"}
								onClick={() => setExpanded((prev) => !prev)}
								className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
							>
								{expanded ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
							</button>
						)}
						<button
							type="button"
							onClick={openPrimary}
							className="inline-flex min-w-0 items-center gap-1.5 text-left hover:underline"
						>
							<IconFileText size={14} className="shrink-0 text-primary" />
							<span className="truncate text-sm font-medium text-foreground">
								{group.title ?? "(title redacted)"}
							</span>
						</button>
						<span
							title={statusTitle}
							className={cn(
								"rounded border px-1.5 py-0.5 text-[10px] font-medium",
								statusPillClasses(group.status),
							)}
						>
							{group.status}
							{group.statusSource !== "frontmatter" && ` · ${group.statusSource}`}
						</span>
						{group.evidenceBadge && (
							<span className="inline-flex items-center gap-0.5 rounded border border-primary/35 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
								<IconSparkles size={10} />
								{group.evidenceBadge}
							</span>
						)}
						{group.hasUncommitted && (
							<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] font-medium text-warning">
								uncommitted
							</span>
						)}
						{group.sourceBranch && (
							<span
								title={`Worktree: ${group.sourceWorktree ?? ""}`}
								className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
							>
								<IconGitBranch size={10} />
								{group.sourceBranch}
							</span>
						)}
						{companions.map((c) => (
							<span
								key={c.path}
								title={c.path}
								className="rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground"
							>
								+{c.role}
							</span>
						))}
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={openPrimary}
							className="max-w-full truncate text-left font-mono text-[11px] text-muted-foreground hover:text-foreground"
						>
							{group.path}
						</button>
						{group.percentDone !== null && (
							<button
								type="button"
								disabled={!hasPhases}
								onClick={() => hasPhases && setExpanded((prev) => !prev)}
								className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground disabled:cursor-default"
							>
								<span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
									<span
										className={cn(
											"block h-full rounded-full transition-all",
											group.percentDone >= 100 ? "bg-success" : "bg-primary",
										)}
										style={{ width: `${Math.min(100, Math.max(0, group.percentDone))}%` }}
									/>
								</span>
								<span className="font-mono text-[10px]">
									{group.phaseCount > 0
										? `${group.currentPhase ? group.currentPhase.label : `${group.completedPhases}/${group.phaseCount} phases`} · ${group.percentDone}%`
										: `${group.percentDone}%`}
								</span>
							</button>
						)}
					</div>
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

				<div className="flex shrink-0 flex-col items-start gap-1 sm:items-end sm:justify-self-end sm:text-right">
					<div className="flex items-center gap-1.5 text-xs">
						{group.openTasks > 0 || group.partialTasks > 0 ? (
							<span className="inline-flex items-center gap-1 rounded bg-warning/20 px-2 py-0.5 font-mono text-[11px] font-medium text-warning">
								<IconChecklist size={12} />
								{group.openTasks} open{group.partialTasks > 0 ? ` · ${group.partialTasks}~` : ""}
							</span>
						) : (
							<span className="inline-flex items-center gap-1 rounded bg-success/15 px-2 py-0.5 font-mono text-[11px] text-success">
								<IconCircleCheck size={12} />
								{group.doneTasks > 0 ? `${group.doneTasks} done` : "0 open"}
							</span>
						)}
					</div>
					<div className="flex items-center gap-1">
						{canWriteLocal && onRequestStatusUpdate && (
							<>
								<button
									type="button"
									title="Mark done (writes status: done to local file)"
									onClick={() => onRequestStatusUpdate(group, "done")}
									className="inline-flex items-center gap-0.5 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground hover:border-success/50 hover:text-success"
								>
									<IconCheck size={10} />
									Done
								</button>
								<button
									type="button"
									title="Park plan (writes status: parked to local file)"
									onClick={() => onRequestStatusUpdate(group, "parked")}
									className="inline-flex items-center gap-0.5 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
								>
									<IconArchive size={10} />
									Park
								</button>
								<button
									type="button"
									title="Drop plan (writes status: dropped to local file)"
									onClick={() => onRequestStatusUpdate(group, "dropped")}
									className="inline-flex items-center gap-0.5 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground hover:border-destructive/50 hover:text-destructive"
								>
									<IconTrash size={10} />
									Drop
								</button>
							</>
						)}
						<span className="text-[11px] text-muted-foreground">
							{formatPlanDate(group.modifiedAt)}
						</span>
					</div>
				</div>
			</div>
			{expanded && hasPhases && <PlanPhaseTree phases={group.evaluatedPhases} />}
		</div>
	);
}
