import {
	IconCircle,
	IconCircleCheck,
	IconCircleDashed,
	IconClockPause,
	IconProgress,
	IconSparkles,
} from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { WorkerEvaluatedPhase } from "@/types/cleanup";

interface PlanPhaseTreeProps {
	phases: WorkerEvaluatedPhase[];
}

function phaseStatusIcon(status: string) {
	switch (status) {
		case "complete":
			return <IconCircleCheck size={13} className="shrink-0 text-success" />;
		case "in_progress":
			return <IconProgress size={13} className="shrink-0 text-primary" />;
		case "deferred":
			return <IconClockPause size={13} className="shrink-0 text-muted-foreground" />;
		case "ignored":
			return <IconCircleDashed size={13} className="shrink-0 text-muted-foreground/60" />;
		default:
			return <IconCircle size={13} className="shrink-0 text-warning" />;
	}
}

function isRepoEvidenceSource(source: string): boolean {
	return (
		source === "pr" ||
		source === "branch" ||
		source === "changelog" ||
		source === "commit" ||
		source === "file_exists"
	);
}

export function PlanPhaseTree({ phases }: PlanPhaseTreeProps) {
	if (phases.length === 0) return null;

	return (
		<div className="mt-2 space-y-1.5 border-t border-border/60 pt-2.5 pl-4">
			{phases.map((phase) => {
				const openItems = phase.items.filter(
					(i) => i.status === "incomplete" || i.status === "in_progress",
				);
				const showEvidence = isRepoEvidenceSource(phase.source);
				const nested = Boolean(phase.parent_id);

				return (
					<div
						key={phase.id}
						className={cn(
							"rounded-md border border-border/60 bg-muted/30 px-2.5 py-1.5 text-xs",
							nested && "ml-4",
							(phase.status === "deferred" || phase.status === "ignored") && "opacity-65",
						)}
					>
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="flex min-w-0 items-center gap-1.5">
								{phaseStatusIcon(phase.status)}
								<span className="truncate font-medium text-foreground">{phase.title}</span>
								{showEvidence && (
									<span
										title={phase.evidence_note ?? `Inferred from ${phase.source}`}
										className="inline-flex items-center gap-0.5 rounded border border-primary/35 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
									>
										<IconSparkles size={10} />
										from {phase.source}
									</span>
								)}
								{phase.status === "deferred" && (
									<span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
										deferred
									</span>
								)}
							</div>
							<div className="flex items-center gap-2 text-[11px] text-muted-foreground">
								{phase.countable_count > 0 && (
									<span className="font-mono">
										{phase.complete_count}/{phase.countable_count} ({phase.percent_done}%)
									</span>
								)}
								{phase.countable_count === 0 && (
									<span className="capitalize">{phase.status.replace("_", " ")}</span>
								)}
							</div>
						</div>

						{openItems.length > 0 && phase.status !== "complete" && (
							<ul className="mt-1.5 space-y-1 border-t border-border/40 pt-1.5 pl-4">
								{openItems.slice(0, 8).map((item) => (
									<li
										key={`${phase.id}:${item.status}:${item.text}`}
										className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"
									>
										<span className="font-mono text-[10px] text-warning">
											{item.status === "in_progress" ? "[~]" : "[ ]"}
										</span>
										<span className="min-w-0 flex-1 truncate text-foreground/90">
											{item.text || "(redacted)"}
										</span>
										{item.likely_done_hint && (
											<span
												title="Named file exists on disk (weak hint only)"
												className="rounded border border-primary/30 bg-primary/10 px-1 py-0.5 text-[9px] text-primary"
											>
												file exists (likely)
											</span>
										)}
									</li>
								))}
								{openItems.length > 8 && (
									<li className="text-[10px] text-muted-foreground">
										+{openItems.length - 8} more open item(s)
									</li>
								)}
							</ul>
						)}
					</div>
				);
			})}
		</div>
	);
}
