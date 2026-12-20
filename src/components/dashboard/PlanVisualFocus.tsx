import {
	IconArrowUpRight,
	IconCheck,
	IconChevronDown,
	IconChevronRight,
	IconCircleCheck,
	IconClockPause,
	IconSparkles,
	IconTargetArrow,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import type { VisualPlanModel, VisualPlanStage } from "@/lib/plan-visual-model";
import {
	stageBarFillClasses,
	stageStatusBadgeClasses,
	stageStatusLabel,
} from "@/lib/plan-visual-styles";
import { PlanProgressRing } from "./PlanProgressRing";
import { PlanVisualTaskList } from "./PlanVisualTaskList";

interface PlanVisualFocusProps {
	model: VisualPlanModel;
	openOnly: boolean;
	onJumpToHeading: (anchorId: string) => void;
}

export function PlanVisualFocus({ model, openOnly, onJumpToHeading }: PlanVisualFocusProps) {
	const defaultFocusId = model.currentFocusStage?.id ?? null;
	const [focusedId, setFocusedId] = useState<string | null>(defaultFocusId);
	const [showCompleted, setShowCompleted] = useState(true);
	const [showDeferred, setShowDeferred] = useState(false);

	useEffect(() => {
		setFocusedId(defaultFocusId);
	}, [defaultFocusId]);

	const activeTopStages = model.stages.filter(
		(s) => s.status !== "deferred" && s.status !== "ignored",
	);
	const focusStage: VisualPlanStage | null =
		(focusedId ? model.flatStages.find((s) => s.id === focusedId) : null) ??
		model.currentFocusStage;
	const overallStatus =
		model.overallPercent >= 100
			? "complete"
			: model.overallPercent > 0 || model.totalInProgress > 0
				? "in_progress"
				: "incomplete";

	return (
		<div className="space-y-3">
			<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4">
				<div className="flex flex-wrap items-center gap-4">
					<PlanProgressRing
						percent={model.overallPercent}
						status={overallStatus}
						size={60}
						strokeWidth={5}
					/>
					<div className="min-w-0 flex-1 space-y-1">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<div className="text-sm font-semibold text-[var(--text)]">Overall Progress</div>
							<div className="font-mono text-xs text-[var(--text-2)]">
								{model.totalCountable > 0
									? `${model.totalComplete}/${model.totalCountable} tasks complete`
									: `${model.completedStages.length}/${activeTopStages.length} stages complete`}
							</div>
						</div>
						<div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-3)]">
							<span>{model.completedStages.length} completed</span>
							<span>{model.totalInProgress} in progress</span>
							<span>{model.totalIncomplete} remaining</span>
							{model.deferredStages.length > 0 && (
								<span>{model.deferredStages.length} deferred</span>
							)}
						</div>
						{activeTopStages.length > 0 && (
							<fieldset
								className="mt-2 flex gap-1 border-0 p-0"
								aria-label="Phase progress segments"
							>
								{activeTopStages.map((stage) => {
									const isSelected = focusStage?.id === stage.id;
									return (
										<button
											key={stage.id}
											type="button"
											onClick={() => setFocusedId(stage.id)}
											title={`${stage.label}: ${stage.title} (${stage.percentDone}%)`}
											className={cn(
												"group relative h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--well)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
												isSelected &&
													"ring-1 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--panel)]",
											)}
										>
											<span
												className={cn(
													"block h-full rounded-full",
													stageBarFillClasses(stage.status),
												)}
												style={{
													width: `${stage.status === "complete" ? 100 : Math.max(stage.percentDone, stage.status === "in_progress" ? 18 : 0)}%`,
												}}
											/>
										</button>
									);
								})}
							</fieldset>
						)}
					</div>
				</div>
			</div>

			{focusStage ? (
				<div className="rounded-lg border border-[var(--accent-dim)] bg-[var(--panel)] p-4">
					<div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--line)] pb-2.5">
						<div className="min-w-0 flex-1 space-y-1">
							<div className="flex flex-wrap items-center gap-1.5">
								<IconTargetArrow size={15} className="shrink-0 text-[var(--accent-ink)]" />
								<span className="font-mono text-[10.5px] font-semibold uppercase text-[var(--accent-ink)]">
									{focusStage.id === model.currentFocusStage?.id
										? "Current Focus"
										: "Selected Stage"}
								</span>
								<span className="rounded bg-[var(--well)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
									{focusStage.label}
								</span>
								<span
									className={cn(
										"rounded border px-1.5 py-0.5 text-[10px] font-medium",
										stageStatusBadgeClasses(focusStage.status),
									)}
								>
									{stageStatusLabel(focusStage.status)}
								</span>
							</div>
							<h3 className="text-base font-semibold text-[var(--text)]">{focusStage.title}</h3>
							{focusStage.summarySnippet && (
								<p className="text-xs text-[var(--text-2)]">{focusStage.summarySnippet}</p>
							)}
						</div>
						{focusStage.anchorId && (
							<button
								type="button"
								onClick={() => onJumpToHeading(focusStage.anchorId ?? "")}
								className="rt-key min-h-[26px] shrink-0 px-2 text-xs"
							>
								<IconArrowUpRight size={12} />
								View in Markdown
							</button>
						)}
					</div>

					<div className="mt-3">
						<PlanVisualTaskList tasks={focusStage.tasks} openOnly={openOnly} />
					</div>
				</div>
			) : (
				<div className="flex items-center gap-2.5 rounded-lg border border-[var(--success)]/40 bg-[var(--success)]/10 p-4 text-xs text-[var(--success)]">
					<IconCircleCheck size={18} className="shrink-0" />
					<span className="font-medium">All active phases in this plan are complete.</span>
				</div>
			)}

			{model.completedStages.length > 0 && (
				<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
					<button
						type="button"
						onClick={() => setShowCompleted((prev) => !prev)}
						className="flex w-full items-center justify-between text-left text-xs font-semibold text-[var(--text)]"
					>
						<span className="flex items-center gap-1.5">
							{showCompleted ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
							<IconCheck size={13} className="text-[var(--success)]" />
							Completed Phases ({model.completedStages.length})
						</span>
					</button>
					{showCompleted && (
						<div className="mt-2.5 flex flex-wrap gap-1.5">
							{model.completedStages.map((stage) => (
								<button
									key={stage.id}
									type="button"
									onClick={() => setFocusedId(stage.id)}
									className="inline-flex items-center gap-1.5 rounded-md border border-[var(--success)]/35 bg-[var(--success)]/10 px-2 py-1 text-xs text-[var(--text-2)] hover:border-[var(--success)]"
								>
									<IconCircleCheck size={12} className="text-[var(--success)]" />
									<span className="line-through">{stage.title}</span>
									{stage.evidenceSource && (
										<span className="inline-flex items-center gap-0.5 font-mono text-[9.5px] text-[var(--accent-ink)]">
											<IconSparkles size={9} />
											{stage.evidenceSource}
										</span>
									)}
								</button>
							))}
						</div>
					)}
				</div>
			)}

			{model.deferredStages.length > 0 && (
				<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
					<button
						type="button"
						onClick={() => setShowDeferred((prev) => !prev)}
						className="flex w-full items-center justify-between text-left text-xs font-semibold text-[var(--text-2)]"
					>
						<span className="flex items-center gap-1.5">
							{showDeferred ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
							<IconClockPause size={13} className="text-[var(--text-3)]" />
							Deferred / Out of Scope ({model.deferredStages.length})
						</span>
					</button>
					{showDeferred && (
						<div className="mt-2.5 flex flex-wrap gap-1.5">
							{model.deferredStages.map((stage) => (
								<button
									key={stage.id}
									type="button"
									onClick={() => stage.anchorId && onJumpToHeading(stage.anchorId)}
									className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--well)] px-2 py-1 text-xs text-[var(--text-3)] hover:text-[var(--text)]"
								>
									<span>{stage.title}</span>
								</button>
							))}
						</div>
					)}
				</div>
			)}
		</div>
	);
}
