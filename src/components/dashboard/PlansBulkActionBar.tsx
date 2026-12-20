import { IconArchive, IconTrash } from "@tabler/icons-react";
import type { PlansViewMode } from "@/hooks/usePlansView";
import type { WritablePlanStatus } from "@/types/cleanup";
import type { PlanCleanupMode } from "./PlanCleanupConfirmModal";

interface PlansBulkActionBarProps {
	mode: PlansViewMode;
	selectedCount: number;
	totalWritableCount: number;
	onToggleSelectAll: () => void;
	onBulkStatus: (status: WritablePlanStatus | "inferred") => void;
	onBulkCleanup: (mode: PlanCleanupMode) => void;
}

export function PlansBulkActionBar({
	mode,
	selectedCount,
	totalWritableCount,
	onToggleSelectAll,
	onBulkStatus,
	onBulkCleanup,
}: PlansBulkActionBarProps) {
	if (selectedCount === 0 && !(mode === "triage" && totalWritableCount > 0)) {
		return null;
	}

	const noneSelected = selectedCount === 0;

	return (
		<div className="rt-float-bar flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
			<div className="flex items-center gap-2">
				<span className="font-semibold text-[var(--text)]">{selectedCount} selected</span>
				<button
					type="button"
					onClick={onToggleSelectAll}
					className="text-[var(--accent-ink)] hover:underline"
				>
					{selectedCount === totalWritableCount ? "Clear" : `Select all (${totalWritableCount})`}
				</button>
			</div>
			<div className="flex flex-wrap items-center gap-1.5">
				{mode === "triage" && (
					<button
						type="button"
						disabled={noneSelected}
						onClick={() => onBulkStatus("inferred")}
						className="rt-key-primary min-h-[28px]"
					>
						Apply Suggested Status
					</button>
				)}
				{mode !== "closed" && (
					<>
						<button
							type="button"
							disabled={noneSelected}
							onClick={() => onBulkStatus("done")}
							className="rt-key min-h-[28px] px-2 text-xs"
						>
							Mark Done
						</button>
						<button
							type="button"
							disabled={noneSelected}
							onClick={() => onBulkStatus("superseded")}
							className="rt-key min-h-[28px] px-2 text-xs"
						>
							Superseded
						</button>
						<button
							type="button"
							disabled={noneSelected}
							onClick={() => onBulkStatus("parked")}
							className="rt-key min-h-[28px] px-2 text-xs"
						>
							Park
						</button>
					</>
				)}
				<button
					type="button"
					disabled={noneSelected}
					onClick={() => onBulkCleanup("archive")}
					className="rt-key min-h-[28px] px-2 text-xs"
				>
					<IconArchive size={13} />
					Archive
				</button>
				<button
					type="button"
					disabled={noneSelected}
					onClick={() => onBulkCleanup("delete")}
					className="rt-key min-h-[28px] border-[var(--danger)]/40 px-2 text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10"
				>
					<IconTrash size={13} />
					Delete
				</button>
			</div>
		</div>
	);
}
