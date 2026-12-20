import {
	IconArrowUpRight,
	IconCircle,
	IconCircleCheck,
	IconClockPause,
	IconProgress,
	IconSparkles,
} from "@tabler/icons-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type {
	PlanBoardGrouping,
	VisualPlanModel,
	VisualPlanStage,
	VisualPlanStatus,
	VisualPlanTask,
} from "@/lib/plan-visual-model";
import { stageBarFillClasses } from "@/lib/plan-visual-styles";

interface PlanVisualBoardProps {
	model: VisualPlanModel;
	grouping: PlanBoardGrouping;
	onChangeGrouping: (next: PlanBoardGrouping) => void;
	onJumpToHeading: (anchorId: string) => void;
}

type BoardColumnKey = "in_progress" | "incomplete" | "complete" | "deferred";

const COLUMNS: Array<{ key: BoardColumnKey; label: string; accentClass: string }> = [
	{ key: "in_progress", label: "In Progress", accentClass: "text-[var(--accent-ink)]" },
	{ key: "incomplete", label: "Remaining", accentClass: "text-[var(--warning)]" },
	{ key: "complete", label: "Completed", accentClass: "text-[var(--success)]" },
	{ key: "deferred", label: "Deferred", accentClass: "text-[var(--text-3)]" },
];

const INITIAL_COLUMN_CAP = 20;

function mapStageColumn(status: VisualPlanStatus): BoardColumnKey {
	if (status === "in_progress") return "in_progress";
	if (status === "complete") return "complete";
	if (status === "deferred" || status === "ignored") return "deferred";
	return "incomplete";
}

function columnHeaderIcon(key: BoardColumnKey) {
	switch (key) {
		case "in_progress":
			return <IconProgress size={13} className="text-[var(--accent-ink)]" />;
		case "complete":
			return <IconCircleCheck size={13} className="text-[var(--success)]" />;
		case "deferred":
			return <IconClockPause size={13} className="text-[var(--text-3)]" />;
		default:
			return <IconCircle size={13} className="text-[var(--warning)]" />;
	}
}

export function PlanVisualBoard({
	model,
	grouping,
	onChangeGrouping,
	onJumpToHeading,
}: PlanVisualBoardProps) {
	const [expandedCols, setExpandedCols] = useState<Set<BoardColumnKey>>(() => new Set());

	const stageList: VisualPlanStage[] = grouping === "step" ? model.flatStages : model.stages;

	function toggleExpandCol(key: BoardColumnKey) {
		setExpandedCols((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	}

	const visibleColumns =
		grouping === "task" ? COLUMNS.filter((c) => c.key !== "deferred") : COLUMNS;

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="text-xs text-[var(--text-2)]">
					Group cards by phase, step, or individual checklist task.
				</span>
				<fieldset
					className="rt-sunken inline-flex items-center gap-0.5 border-0 p-0.5"
					aria-label="Board grouping"
				>
					{(
						[
							{ id: "phase", label: "By Phase" },
							{ id: "step", label: "By Step" },
							{ id: "task", label: "By Task" },
						] as const
					).map((opt) => (
						<button
							key={opt.id}
							type="button"
							aria-pressed={grouping === opt.id}
							onClick={() => onChangeGrouping(opt.id)}
							className={cn(
								"rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
								grouping === opt.id
									? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
									: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
							)}
						>
							{opt.label}
						</button>
					))}
				</fieldset>
			</div>

			<div
				className={cn(
					"grid grid-cols-1 gap-2.5 sm:grid-cols-2",
					visibleColumns.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3",
				)}
			>
				{visibleColumns.map((col) => {
					const items: Array<VisualPlanStage | VisualPlanTask> =
						grouping === "task"
							? model.allTasks.filter((t) => t.status === col.key)
							: stageList.filter((s) => mapStageColumn(s.status) === col.key);

					const isExpanded = expandedCols.has(col.key);
					const visibleItems = isExpanded ? items : items.slice(0, INITIAL_COLUMN_CAP);
					const hiddenCount = Math.max(0, items.length - visibleItems.length);

					return (
						<div
							key={col.key}
							className="flex flex-col rounded-lg border border-[var(--line)] bg-[var(--well)]/60 p-2.5"
						>
							<div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--line)]/70 pb-1.5">
								<span
									className={cn("flex items-center gap-1.5 text-xs font-semibold", col.accentClass)}
								>
									{columnHeaderIcon(col.key)}
									{col.label}
								</span>
								<span className="rounded-full bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
									{items.length}
								</span>
							</div>

							{visibleItems.length === 0 ? (
								<div className="py-4 text-center text-[11px] text-[var(--text-3)]">None</div>
							) : (
								<div className="space-y-2">
									{grouping === "task"
										? (visibleItems as VisualPlanTask[]).map((task) => {
												const isDone = task.status === "complete";
												return (
													<div
														key={task.id}
														className="rounded-md border border-[var(--line)] bg-[var(--panel)] p-2 text-xs"
													>
														<div className="mb-1 flex items-center justify-between gap-1">
															<span className="truncate rounded bg-[var(--well)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-3)]">
																{task.parentPhaseLabel}
															</span>
															{task.anchorId && (
																<button
																	type="button"
																	onClick={() => onJumpToHeading(task.anchorId ?? "")}
																	title="Jump to section in Rendered Markdown"
																	className="text-[var(--text-3)] hover:text-[var(--text)]"
																>
																	<IconArrowUpRight size={12} />
																</button>
															)}
														</div>
														<p
															className={cn(
																"break-words leading-snug",
																isDone ? "text-[var(--text-3)] line-through" : "text-[var(--text)]",
															)}
														>
															{task.text}
														</p>
														{!isDone && task.likelyDoneHint && (
															<span className="mt-1 inline-flex items-center gap-0.5 rounded border border-[var(--accent-dim)] bg-[var(--accent)]/10 px-1 py-0.5 text-[9.5px] text-[var(--accent-ink)]">
																<IconSparkles size={9} />
																file exists
															</span>
														)}
													</div>
												);
											})
										: (visibleItems as VisualPlanStage[]).map((stage) => {
												const isDone = stage.status === "complete";
												return (
													<div
														key={stage.id}
														className="rounded-md border border-[var(--line)] bg-[var(--panel)] p-2.5 text-xs"
													>
														<div className="mb-1 flex items-center justify-between gap-1">
															<span className="rounded bg-[var(--well)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-2)]">
																{stage.label}
															</span>
															{stage.anchorId && (
																<button
																	type="button"
																	onClick={() => onJumpToHeading(stage.anchorId ?? "")}
																	title="Jump to section in Rendered Markdown"
																	className="text-[var(--text-3)] hover:text-[var(--text)]"
																>
																	<IconArrowUpRight size={12} />
																</button>
															)}
														</div>
														<div
															className={cn(
																"font-semibold leading-snug",
																isDone ? "text-[var(--text-2)] line-through" : "text-[var(--text)]",
															)}
														>
															{stage.title}
														</div>
														{stage.countableCount > 0 && (
															<div className="mt-1.5 space-y-1">
																<div className="flex justify-between font-mono text-[10px] text-[var(--text-3)]">
																	<span>
																		{stage.completeCount}/{stage.countableCount} tasks
																	</span>
																	<span>{stage.percentDone}%</span>
																</div>
																<div className="h-1 w-full overflow-hidden rounded-full bg-[var(--well)]">
																	<div
																		className={cn(
																			"h-full rounded-full",
																			stageBarFillClasses(stage.status),
																		)}
																		style={{ width: `${stage.percentDone}%` }}
																	/>
																</div>
															</div>
														)}
														{stage.evidenceSource && (
															<span
																title={
																	stage.evidenceNote ?? `Inferred from ${stage.evidenceSource}`
																}
																className="mt-1.5 inline-flex items-center gap-0.5 rounded border border-[var(--accent-dim)] bg-[var(--accent)]/12 px-1.5 py-0.5 text-[9.5px] text-[var(--accent-ink)]"
															>
																<IconSparkles size={9} />
																from {stage.evidenceSource}
															</span>
														)}
													</div>
												);
											})}

									{hiddenCount > 0 && (
										<button
											type="button"
											onClick={() => toggleExpandCol(col.key)}
											className="rt-key min-h-[26px] w-full justify-center text-[11px]"
										>
											Show {hiddenCount} more
										</button>
									)}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}
