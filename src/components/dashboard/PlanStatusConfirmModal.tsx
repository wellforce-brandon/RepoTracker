import { IconAlertTriangle, IconCheck, IconX } from "@tabler/icons-react";
import type { WritablePlanStatus } from "@/types/cleanup";

export interface PendingPlanStatusWrite {
	repoPath: string;
	repoName: string;
	relPath: string;
	title: string;
	newStatus: WritablePlanStatus;
}

interface PlanStatusConfirmModalProps {
	items: PendingPlanStatusWrite[];
	busy: boolean;
	error: string | null;
	onConfirm: () => void;
	onCancel: () => void;
}

export function PlanStatusConfirmModal({
	items,
	busy,
	error,
	onConfirm,
	onCancel,
}: PlanStatusConfirmModalProps) {
	if (items.length === 0) return null;
	const single = items.length === 1 ? items[0] : null;

	return (
		<div
			data-rt-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
			style={{ background: "var(--scrim)" }}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="plan-status-confirm-title"
				className="w-full max-w-lg rounded-2xl border border-[var(--line-2)] p-5"
				style={{ background: "var(--float)", boxShadow: "var(--depth-float)" }}
			>
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-center gap-2">
						<IconAlertTriangle size={18} className="shrink-0 text-warning" />
						<h3 id="plan-status-confirm-title" className="text-sm font-semibold text-foreground">
							{single
								? `Set plan status to "${single.newStatus}"?`
								: `Update status on ${items.length} local plan files?`}
						</h3>
					</div>
					<button
						type="button"
						disabled={busy}
						onClick={onCancel}
						className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
					>
						<IconX size={16} />
					</button>
				</div>

				<p className="mt-2 text-xs text-muted-foreground">
					This writes only the YAML frontmatter <code className="font-mono">status:</code> line in
					each local file (preserving existing content and line endings), then rescans.
				</p>

				<div className="mt-3 max-h-56 space-y-1.5 overflow-auto rounded-lg border border-border bg-muted/40 p-2.5">
					{items.map((item) => (
						<div
							key={`${item.repoPath}::${item.relPath}`}
							className="flex items-center justify-between gap-2 text-xs"
						>
							<div className="min-w-0">
								<div className="truncate font-medium text-foreground">
									{item.repoName} / {item.title}
								</div>
								<div className="truncate font-mono text-[11px] text-muted-foreground">
									{item.relPath}
								</div>
							</div>
							<span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] text-primary">
								status: {item.newStatus}
							</span>
						</div>
					))}
				</div>

				{error && (
					<div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
						{error}
					</div>
				)}

				<div className="mt-4 flex items-center justify-end gap-2">
					<button
						type="button"
						disabled={busy}
						onClick={onCancel}
						className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={busy}
						onClick={onConfirm}
						className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
					>
						<IconCheck size={14} />
						{busy ? "Writing..." : single ? "Write status line" : `Write ${items.length} files`}
					</button>
				</div>
			</div>
		</div>
	);
}
