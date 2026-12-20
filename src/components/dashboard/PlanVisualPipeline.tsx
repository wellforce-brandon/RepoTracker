import { IconArrowRight, IconArrowUpRight, IconSparkles } from "@tabler/icons-react";
import { Fragment, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import type { VisualPlanModel, VisualPlanStage } from "@/lib/plan-visual-model";
import { stageStatusBadgeClasses, stageStatusLabel } from "@/lib/plan-visual-styles";
import { PlanProgressRing } from "./PlanProgressRing";
import { PlanVisualTaskList } from "./PlanVisualTaskList";

interface PlanVisualPipelineProps {
	model: VisualPlanModel;
	openOnly: boolean;
	onJumpToHeading: (anchorId: string) => void;
}

export function PlanVisualPipeline({ model, openOnly, onJumpToHeading }: PlanVisualPipelineProps) {
	const defaultStageId = model.currentFocusStage?.id ?? model.stages[0]?.id ?? null;
	const [selectedId, setSelectedId] = useState<string | null>(defaultStageId);

	useEffect(() => {
		setSelectedId(defaultStageId);
	}, [defaultStageId]);

	const selectedStage: VisualPlanStage | null =
		model.stages.find((s) => s.id === selectedId) ??
		model.flatStages.find((s) => s.id === selectedId) ??
		model.stages[0] ??
		null;

	function handleKeyDown(idx: number, key: string) {
		if (key !== "ArrowRight" && key !== "ArrowLeft") return;
		const delta = key === "ArrowRight" ? 1 : -1;
		const nextIdx = (idx + delta + model.stages.length) % model.stages.length;
		const nextStage = model.stages[nextIdx];
		if (nextStage) setSelectedId(nextStage.id);
	}

	return (
		<div className="space-y-3">
			<div
				className="flex items-stretch gap-2 overflow-x-auto pb-2"
				role="tablist"
				aria-label="Plan stages"
			>
				{model.stages.map((stage, idx) => {
					const active = selectedStage?.id === stage.id;
					const muted = stage.status === "deferred" || stage.status === "ignored";
					return (
						<Fragment key={stage.id}>
							<button
								type="button"
								role="tab"
								aria-selected={active}
								onClick={() => setSelectedId(stage.id)}
								onKeyDown={(e) => handleKeyDown(idx, e.key)}
								className={cn(
									"flex min-w-[200px] max-w-[240px] shrink-0 flex-col justify-between gap-2 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
									active
										? "border-[var(--accent-dim)] bg-[var(--raised)]"
										: "border-[var(--line)] bg-[var(--panel)] hover:border-[var(--text-3)]",
									muted && "opacity-75",
								)}
							>
								<div className="flex items-start justify-between gap-2">
									<div className="min-w-0 flex-1 space-y-1">
										<span className="inline-block rounded bg-[var(--well)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
											{stage.label}
										</span>
										<div
											className={cn(
												"line-clamp-2 text-xs font-semibold leading-snug",
												stage.status === "complete"
													? "text-[var(--text-2)] line-through"
													: "text-[var(--text)]",
											)}
										>
											{stage.title}
										</div>
									</div>
									<PlanProgressRing percent={stage.percentDone} status={stage.status} size={40} />
								</div>

								<div className="flex flex-wrap items-center justify-between gap-1.5">
									<span
										className={cn(
											"rounded border px-1.5 py-0.5 text-[10px] font-medium",
											stageStatusBadgeClasses(stage.status),
										)}
									>
										{stageStatusLabel(stage.status)}
									</span>
									{stage.countableCount > 0 && (
										<span className="font-mono text-[10.5px] text-[var(--text-3)]">
											{stage.completeCount}/{stage.countableCount}
										</span>
									)}
								</div>

								{stage.children.length > 0 && (
									<div className="flex flex-wrap gap-1 border-t border-[var(--line)]/60 pt-1.5">
										{stage.children.slice(0, 4).map((child) => (
											<span
												key={child.id}
												className={cn(
													"rounded border px-1 py-0.5 font-mono text-[9.5px]",
													stageStatusBadgeClasses(child.status),
												)}
											>
												{child.label}
											</span>
										))}
										{stage.children.length > 4 && (
											<span className="font-mono text-[9.5px] text-[var(--text-3)]">
												+{stage.children.length - 4}
											</span>
										)}
									</div>
								)}
							</button>

							{idx < model.stages.length - 1 && (
								<div className="flex shrink-0 items-center text-[var(--text-3)]" aria-hidden="true">
									<IconArrowRight size={16} />
								</div>
							)}
						</Fragment>
					);
				})}
			</div>

			{selectedStage && (
				<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4">
					<div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--line)] pb-2.5">
						<div className="min-w-0 flex-1 space-y-1">
							<div className="flex flex-wrap items-center gap-1.5">
								<span className="rounded bg-[var(--well)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-2)]">
									{selectedStage.label}
								</span>
								<h3 className="text-sm font-semibold text-[var(--text)]">{selectedStage.title}</h3>
								<span
									className={cn(
										"rounded border px-1.5 py-0.5 text-[10px] font-medium",
										stageStatusBadgeClasses(selectedStage.status),
									)}
								>
									{stageStatusLabel(selectedStage.status)}
								</span>
								{selectedStage.evidenceSource && (
									<span
										title={
											selectedStage.evidenceNote ?? `Inferred from ${selectedStage.evidenceSource}`
										}
										className="inline-flex items-center gap-0.5 rounded border border-[var(--accent-dim)] bg-[var(--accent)]/12 px-1.5 py-0.5 text-[10px] text-[var(--accent-ink)]"
									>
										<IconSparkles size={10} />
										from {selectedStage.evidenceSource}
									</span>
								)}
							</div>
							{selectedStage.summarySnippet && (
								<p className="text-xs text-[var(--text-2)]">{selectedStage.summarySnippet}</p>
							)}
						</div>

						{selectedStage.anchorId && (
							<button
								type="button"
								onClick={() => onJumpToHeading(selectedStage.anchorId ?? "")}
								className="rt-key min-h-[26px] shrink-0 px-2 text-xs"
							>
								<IconArrowUpRight size={12} />
								View in Markdown
							</button>
						)}
					</div>

					<div className="mt-3 space-y-3">
						{selectedStage.tasks.length > 0 ? (
							<PlanVisualTaskList tasks={selectedStage.tasks} openOnly={openOnly} />
						) : selectedStage.children.length === 0 ? (
							<p className="text-xs text-[var(--text-3)]">
								No checklist items directly under this stage.
							</p>
						) : null}

						{selectedStage.children.length > 0 && (
							<div className="space-y-2">
								<div className="font-mono text-[10px] uppercase text-[var(--text-3)]">
									Sub-steps ({selectedStage.children.length})
								</div>
								<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
									{selectedStage.children.map((child) => (
										<div
											key={child.id}
											className="rounded-md border border-[var(--line)] bg-[var(--well)]/60 p-2.5"
										>
											<div className="mb-1.5 flex items-center justify-between gap-2">
												<span
													className={cn(
														"truncate text-xs font-semibold",
														child.status === "complete"
															? "text-[var(--text-2)] line-through"
															: "text-[var(--text)]",
													)}
												>
													{child.title}
												</span>
												<span
													className={cn(
														"shrink-0 rounded border px-1.5 py-0.5 text-[9.5px] font-medium",
														stageStatusBadgeClasses(child.status),
													)}
												>
													{child.countableCount > 0
														? `${child.completeCount}/${child.countableCount}`
														: stageStatusLabel(child.status)}
												</span>
											</div>
											<PlanVisualTaskList tasks={child.tasks} openOnly={openOnly} />
										</div>
									))}
								</div>
							</div>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
