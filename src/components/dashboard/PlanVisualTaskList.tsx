import { IconCircle, IconCircleCheck, IconProgress, IconSparkles } from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { VisualPlanTask } from "@/lib/plan-visual-model";

interface PlanVisualTaskListProps {
	tasks: VisualPlanTask[];
	openOnly?: boolean;
	maxVisible?: number;
	className?: string;
}

export function PlanVisualTaskList({
	tasks,
	openOnly = false,
	maxVisible,
	className,
}: PlanVisualTaskListProps) {
	if (tasks.length === 0) return null;

	const completedHidden = openOnly ? tasks.filter((t) => t.status === "complete").length : 0;
	const filtered = openOnly ? tasks.filter((t) => t.status !== "complete") : tasks;
	const visible = maxVisible ? filtered.slice(0, maxVisible) : filtered;
	const overflowCount = Math.max(0, filtered.length - visible.length);

	if (visible.length === 0 && completedHidden > 0) {
		return (
			<p className={cn("text-[11px] text-[var(--text-3)]", className)}>
				All {completedHidden} task{completedHidden === 1 ? "" : "s"} completed (hidden by Open only
				filter).
			</p>
		);
	}

	return (
		<ul className={cn("space-y-1.5", className)}>
			{visible.map((task) => {
				const isDone = task.status === "complete";
				const isPartial = task.status === "in_progress";
				return (
					<li key={task.id} className="flex items-start gap-2 text-xs leading-snug">
						{isDone ? (
							<IconCircleCheck
								size={14}
								className="mt-0.5 shrink-0 text-[var(--success)]"
								aria-label="Complete"
							/>
						) : isPartial ? (
							<IconProgress
								size={14}
								className="mt-0.5 shrink-0 text-[var(--accent-ink)]"
								aria-label="In progress"
							/>
						) : (
							<IconCircle
								size={14}
								className="mt-0.5 shrink-0 text-[var(--text-3)]"
								aria-label="Remaining"
							/>
						)}
						<div className="min-w-0 flex-1">
							<span
								className={cn(
									"break-words",
									isDone ? "text-[var(--text-3)] line-through" : "text-[var(--text)]",
								)}
							>
								{task.text}
							</span>
							{isPartial && (
								<span className="ml-1.5 inline-flex rounded border border-[var(--accent-dim)] bg-[var(--accent)]/12 px-1 py-0.5 font-mono text-[9.5px] text-[var(--accent-ink)]">
									in progress
								</span>
							)}
							{!isDone && task.likelyDoneHint && (
								<span
									title="Named file exists on disk (weak hint)"
									className="ml-1.5 inline-flex items-center gap-0.5 rounded border border-[var(--accent-dim)] bg-[var(--accent)]/10 px-1 py-0.5 text-[9.5px] text-[var(--accent-ink)]"
								>
									<IconSparkles size={9} />
									file exists
								</span>
							)}
						</div>
					</li>
				);
			})}
			{overflowCount > 0 && (
				<li className="pl-5 font-mono text-[10.5px] text-[var(--text-3)]">
					+{overflowCount} more task{overflowCount === 1 ? "" : "s"}
				</li>
			)}
			{completedHidden > 0 && visible.length > 0 && (
				<li className="pl-5 font-mono text-[10.5px] text-[var(--text-3)]">
					{completedHidden} completed task{completedHidden === 1 ? "" : "s"} hidden
				</li>
			)}
		</ul>
	);
}
