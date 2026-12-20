import {
	IconArrowUpRight,
	IconChevronDown,
	IconChevronRight,
	IconCircle,
	IconCircleCheck,
	IconCircleDashed,
	IconClockPause,
	IconProgress,
	IconSparkles,
} from "@tabler/icons-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type { VisualPlanModel, VisualPlanStage, VisualPlanStatus } from "@/lib/plan-visual-model";
import {
	stageBarFillClasses,
	stageStatusBadgeClasses,
	stageStatusLabel,
} from "@/lib/plan-visual-styles";
import { PlanVisualTaskList } from "./PlanVisualTaskList";

interface PlanVisualTimelineProps {
	model: VisualPlanModel;
	openOnly: boolean;
	onJumpToHeading: (anchorId: string) => void;
}

function timelineNodeIcon(status: VisualPlanStatus) {
	switch (status) {
		case "complete":
			return <IconCircleCheck size={16} className="text-[var(--success)]" />;
		case "in_progress":
			return <IconProgress size={16} className="text-[var(--accent-ink)]" />;
		case "deferred":
			return <IconClockPause size={16} className="text-[var(--text-3)]" />;
		case "ignored":
			return <IconCircleDashed size={16} className="text-[var(--text-3)]" />;
		default:
			return <IconCircle size={16} className="text-[var(--warning)]" />;
	}
}

interface TimelineStageCardProps {
	stage: VisualPlanStage;
	depth: number;
	openOnly: boolean;
	collapsedIds: ReadonlySet<string>;
	onToggleCollapse: (id: string) => void;
	onJumpToHeading: (anchorId: string) => void;
}

function TimelineStageCard({
	stage,
	depth,
	openOnly,
	collapsedIds,
	onToggleCollapse,
	onJumpToHeading,
}: TimelineStageCardProps) {
	const isCollapsed = collapsedIds.has(stage.id);
	const isMuted = stage.status === "deferred" || stage.status === "ignored";
	const hasBody = Boolean(
		stage.summarySnippet || stage.tasks.length > 0 || stage.children.length > 0,
	);

	return (
		<div className={cn("relative pl-7", depth > 0 && "mt-2")}>
			<span
				aria-hidden="true"
				className="absolute top-3 left-0 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--panel)]"
			>
				{timelineNodeIcon(stage.status)}
			</span>

			<div
				className={cn(
					"rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3",
					stage.status === "in_progress" && "border-[var(--accent-dim)]",
					isMuted && "opacity-75",
				)}
			>
				<div className="flex flex-wrap items-start justify-between gap-2">
					<button
						type="button"
						disabled={!hasBody}
						onClick={() => onToggleCollapse(stage.id)}
						className="flex min-w-0 flex-1 items-start gap-1.5 text-left"
					>
						{hasBody ? (
							isCollapsed ? (
								<IconChevronRight size={14} className="mt-0.5 shrink-0 text-[var(--text-3)]" />
							) : (
								<IconChevronDown size={14} className="mt-0.5 shrink-0 text-[var(--text-3)]" />
							)
						) : null}
						<div className="min-w-0 flex-1">
							<div className="flex flex-wrap items-center gap-1.5">
								<span className="rounded bg-[var(--well)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-2)]">
									{stage.label}
								</span>
								<span
									className={cn(
										"text-sm font-semibold",
										stage.status === "complete"
											? "text-[var(--text-2)] line-through"
											: "text-[var(--text)]",
									)}
								>
									{stage.title}
								</span>
								<span
									className={cn(
										"rounded border px-1.5 py-0.5 text-[10px] font-medium",
										stageStatusBadgeClasses(stage.status),
									)}
								>
									{stageStatusLabel(stage.status)}
								</span>
								{stage.evidenceSource && (
									<span
										title={stage.evidenceNote ?? `Inferred from ${stage.evidenceSource}`}
										className="inline-flex items-center gap-0.5 rounded border border-[var(--accent-dim)] bg-[var(--accent)]/12 px-1.5 py-0.5 text-[10px] text-[var(--accent-ink)]"
									>
										<IconSparkles size={10} />
										from {stage.evidenceSource}
									</span>
								)}
							</div>
						</div>
					</button>

					<div className="flex shrink-0 items-center gap-2">
						{stage.countableCount > 0 && (
							<span className="font-mono text-[11px] text-[var(--text-2)]">
								{stage.completeCount}/{stage.countableCount} ({stage.percentDone}%)
							</span>
						)}
						{stage.anchorId && (
							<button
								type="button"
								onClick={() => onJumpToHeading(stage.anchorId ?? "")}
								title="Jump to section in Rendered Markdown"
								className="rt-key min-h-[22px] px-1.5 text-[10.5px]"
							>
								<IconArrowUpRight size={11} />
								Markdown
							</button>
						)}
					</div>
				</div>

				{stage.countableCount > 0 && (
					<div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--well)]">
						<div
							className={cn(
								"h-full rounded-full transition-all",
								stageBarFillClasses(stage.status),
							)}
							style={{ width: `${Math.max(0, Math.min(100, stage.percentDone))}%` }}
						/>
					</div>
				)}

				{!isCollapsed && hasBody && (
					<div className="mt-2.5 space-y-2.5 border-t border-[var(--line)]/70 pt-2.5">
						{stage.summarySnippet && (
							<p className="text-xs leading-relaxed text-[var(--text-2)]">{stage.summarySnippet}</p>
						)}
						<PlanVisualTaskList tasks={stage.tasks} openOnly={openOnly} />
						{stage.children.length > 0 && (
							<div className="relative space-y-2 before:absolute before:top-2 before:bottom-2 before:left-2.5 before:w-px before:bg-[var(--line)]">
								{stage.children.map((child) => (
									<TimelineStageCard
										key={child.id}
										stage={child}
										depth={depth + 1}
										openOnly={openOnly}
										collapsedIds={collapsedIds}
										onToggleCollapse={onToggleCollapse}
										onJumpToHeading={onJumpToHeading}
									/>
								))}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

export function PlanVisualTimeline({ model, openOnly, onJumpToHeading }: PlanVisualTimelineProps) {
	const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

	function toggleCollapse(id: string) {
		setCollapsedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	return (
		<div className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-2.5 before:w-px before:bg-[var(--line)]">
			{model.stages.map((stage) => (
				<TimelineStageCard
					key={stage.id}
					stage={stage}
					depth={0}
					openOnly={openOnly}
					collapsedIds={collapsedIds}
					onToggleCollapse={toggleCollapse}
					onJumpToHeading={onJumpToHeading}
				/>
			))}
		</div>
	);
}
