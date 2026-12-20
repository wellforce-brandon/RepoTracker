import {
	IconArrowUpRight,
	IconFileText,
	IconFilter,
	IconLayoutKanban,
	IconListTree,
	IconRoute,
	IconTargetArrow,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import {
	buildVisualPlanModel,
	type PlanBoardGrouping,
	type PlanVisualLayout,
} from "@/lib/plan-visual-model";
import type { WorkerEvaluatedPhase } from "@/types/cleanup";
import { PlanVisualBoard } from "./PlanVisualBoard";
import { PlanVisualFocus } from "./PlanVisualFocus";
import { PlanVisualPipeline } from "./PlanVisualPipeline";
import { PlanVisualTimeline } from "./PlanVisualTimeline";

interface PlanVisualViewProps {
	content: string;
	evaluatedPhases: WorkerEvaluatedPhase[];
	layout: PlanVisualLayout;
	boardGrouping: PlanBoardGrouping;
	onChangeLayout: (next: PlanVisualLayout) => void;
	onChangeBoardGrouping: (next: PlanBoardGrouping) => void;
	onJumpToHeading: (anchorId: string) => void;
	onSwitchToRendered: () => void;
}

const LAYOUT_OPTIONS: Array<{
	id: PlanVisualLayout;
	label: string;
	icon: typeof IconListTree;
}> = [
	{ id: "timeline", label: "Timeline", icon: IconListTree },
	{ id: "pipeline", label: "Pipeline", icon: IconRoute },
	{ id: "board", label: "Board", icon: IconLayoutKanban },
	{ id: "focus", label: "Focus", icon: IconTargetArrow },
];

export function PlanVisualView({
	content,
	evaluatedPhases,
	layout,
	boardGrouping,
	onChangeLayout,
	onChangeBoardGrouping,
	onJumpToHeading,
	onSwitchToRendered,
}: PlanVisualViewProps) {
	const [openOnly, setOpenOnly] = useState(false);

	const model = useMemo(
		() => buildVisualPlanModel(content, evaluatedPhases),
		[content, evaluatedPhases],
	);

	function handleLayoutKeyDown(idx: number, key: string) {
		if (key !== "ArrowRight" && key !== "ArrowLeft") return;
		const delta = key === "ArrowRight" ? 1 : -1;
		const next = LAYOUT_OPTIONS[(idx + delta + LAYOUT_OPTIONS.length) % LAYOUT_OPTIONS.length];
		if (next) onChangeLayout(next.id);
	}

	if (!model.hasStructuredPhases) {
		return (
			<div className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
				<div className="space-y-1">
					<h3 className="text-sm font-semibold text-[var(--text)]">
						No phases or task checklists found
					</h3>
					<p className="text-xs text-[var(--text-2)]">
						Visual mode organizes plans with Phase, Step, Stage, Milestone, Part, Wave, or Sprint
						headings, or Markdown checklists.
					</p>
				</div>

				{model.outlineHeadings.length > 0 && (
					<div className="space-y-1.5 border-t border-[var(--line)] pt-3">
						<div className="font-mono text-[10px] uppercase text-[var(--text-3)]">
							Document Headings
						</div>
						<div className="flex flex-wrap gap-1.5">
							{model.outlineHeadings.slice(0, 14).map((h) => (
								<button
									key={h.anchorId}
									type="button"
									onClick={() => onJumpToHeading(h.anchorId)}
									className="rt-key min-h-[26px] px-2 text-xs"
								>
									<span>{h.text}</span>
									<IconArrowUpRight size={11} />
								</button>
							))}
						</div>
					</div>
				)}

				<div>
					<button
						type="button"
						onClick={onSwitchToRendered}
						className="rt-key-primary min-h-[28px] px-3 text-xs"
					>
						<IconFileText size={13} />
						Switch to Rendered Markdown
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div
					className="rt-sunken inline-flex flex-wrap items-center gap-0.5 p-0.5"
					role="tablist"
					aria-label="Visual layout mode"
				>
					{LAYOUT_OPTIONS.map((opt, idx) => {
						const Icon = opt.icon;
						const active = layout === opt.id;
						return (
							<button
								key={opt.id}
								type="button"
								role="tab"
								aria-selected={active}
								onClick={() => onChangeLayout(opt.id)}
								onKeyDown={(e) => handleLayoutKeyDown(idx, e.key)}
								className={cn(
									"inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
									active
										? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
										: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
								)}
							>
								<Icon size={13} />
								{opt.label}
							</button>
						);
					})}
				</div>

				<div className="flex flex-wrap items-center gap-2">
					{model.sourceMode === "markdown_fallback" && (
						<span className="rounded border border-[var(--line)] bg-[var(--well)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-3)]">
							Grouped by headings
						</span>
					)}
					{layout !== "board" && model.totalComplete > 0 && (
						<button
							type="button"
							aria-pressed={openOnly}
							onClick={() => setOpenOnly((prev) => !prev)}
							className={cn("rt-key min-h-[26px] px-2 text-xs", openOnly && "rt-key-active")}
						>
							<IconFilter size={12} />
							Open only
						</button>
					)}
				</div>
			</div>

			{layout === "timeline" && (
				<PlanVisualTimeline model={model} openOnly={openOnly} onJumpToHeading={onJumpToHeading} />
			)}
			{layout === "pipeline" && (
				<PlanVisualPipeline model={model} openOnly={openOnly} onJumpToHeading={onJumpToHeading} />
			)}
			{layout === "board" && (
				<PlanVisualBoard
					model={model}
					grouping={boardGrouping}
					onChangeGrouping={onChangeBoardGrouping}
					onJumpToHeading={onJumpToHeading}
				/>
			)}
			{layout === "focus" && (
				<PlanVisualFocus model={model} openOnly={openOnly} onJumpToHeading={onJumpToHeading} />
			)}
		</div>
	);
}
