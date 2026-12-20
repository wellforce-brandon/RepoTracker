import { IconTag, IconX } from "@tabler/icons-react";
import type { PlansViewMode } from "@/hooks/usePlansView";
import type { PlanStatus } from "@/types/cleanup";
import type { WorkerMachineSummary } from "@/types/worker";

interface PlansSliceRailProps {
	mode: PlansViewMode;
	onChangeMode: (mode: PlansViewMode) => void;
	totalCount: number;
	triageCount: number;
	closedCount: number;
	openCount: number;
	openOnly: boolean;
	onToggleOpenOnly: () => void;
	hideClosed: boolean;
	onChangeHideClosed: (v: boolean) => void;
	needsReviewOnly: boolean;
	needsReviewCount: number;
	onToggleNeedsReview: () => void;
	hasOverlapOnly: boolean;
	overlapCount: number;
	onToggleHasOverlap: () => void;
	commitFilter: "all" | "uncommitted" | "committed";
	onChangeCommitFilter: (v: "all" | "uncommitted" | "committed") => void;
	statusFilter: "all" | PlanStatus;
	onChangeStatusFilter: (v: "all" | PlanStatus) => void;
	includeReference: boolean;
	onChangeIncludeReference: (v: boolean) => void;
	availableTags: Array<{ slug: string; count: number }>;
	selectedTags: string[];
	onToggleTag: (tag: string) => void;
	onClearTags: () => void;
	machines: WorkerMachineSummary[];
	machineFilter: string;
	onChangeMachineFilter: (id: string) => void;
	workerConfigured: boolean;
}

export function PlansSliceRail(props: PlansSliceRailProps) {
	return (
		<div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
			<div className="space-y-0.5">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Views
				</div>
				<button
					type="button"
					aria-current={
						props.mode === "all" &&
						!props.openOnly &&
						!props.needsReviewOnly &&
						!props.hasOverlapOnly
							? "true"
							: undefined
					}
					onClick={() => {
						props.onChangeMode("all");
						if (props.openOnly) props.onToggleOpenOnly();
						if (props.needsReviewOnly) props.onToggleNeedsReview();
						if (props.hasOverlapOnly) props.onToggleHasOverlap();
					}}
					className="rt-rail-item"
				>
					<span>All Plans</span>
					<span className="font-mono text-[10px] text-[var(--text-2)]">{props.totalCount}</span>
				</button>
				<button
					type="button"
					aria-current={props.mode === "triage" ? "true" : undefined}
					onClick={() => props.onChangeMode(props.mode === "triage" ? "all" : "triage")}
					className="rt-rail-item"
				>
					<span>Triage</span>
					<span className="font-mono text-[10px] text-[var(--warning)]">{props.triageCount}</span>
				</button>
				<button
					type="button"
					aria-current={props.openOnly ? "true" : undefined}
					onClick={() => {
						if (!props.openOnly && props.mode === "closed") props.onChangeMode("all");
						props.onToggleOpenOnly();
					}}
					className="rt-rail-item"
				>
					<span>Open Only</span>
					<span className="font-mono text-[10px] text-[var(--text-2)]">{props.openCount}</span>
				</button>
				<button
					type="button"
					aria-current={props.needsReviewOnly ? "true" : undefined}
					onClick={props.onToggleNeedsReview}
					className="rt-rail-item"
				>
					<span>Needs Review</span>
					<span className="font-mono text-[10px] text-[var(--warning)]">
						{props.needsReviewCount}
					</span>
				</button>
				<button
					type="button"
					aria-current={props.hasOverlapOnly ? "true" : undefined}
					onClick={props.onToggleHasOverlap}
					className="rt-rail-item"
				>
					<span>Overlaps</span>
					<span className="font-mono text-[10px] text-[var(--warning)]">{props.overlapCount}</span>
				</button>
				<button
					type="button"
					aria-current={props.mode === "closed" ? "true" : undefined}
					onClick={() => {
						if (props.mode !== "closed" && props.openOnly) props.onToggleOpenOnly();
						props.onChangeMode(props.mode === "closed" ? "all" : "closed");
					}}
					title="Done, superseded, dropped, and parked plans (ready for archive or deletion)"
					className="rt-rail-item"
				>
					<span>Closed</span>
					<span className="font-mono text-[10px] text-[var(--text-3)]">{props.closedCount}</span>
				</button>
			</div>

			<div className="space-y-1.5 border-t border-[var(--line)] pt-2">
				<div className="px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Filters
				</div>
				{props.workerConfigured && props.machines.length > 1 && (
					<select
						aria-label="Filter plans by machine"
						value={props.machineFilter}
						onChange={(e) => props.onChangeMachineFilter(e.target.value)}
						className="rt-input min-h-[28px] w-full px-2 text-xs"
					>
						<option value="all">All machines</option>
						{props.machines.map((m) => (
							<option key={m.machine_id} value={m.machine_id}>
								{m.display_name}
							</option>
						))}
					</select>
				)}
				<select
					aria-label="Filter plans by status"
					value={props.statusFilter}
					onChange={(e) => props.onChangeStatusFilter(e.target.value as "all" | PlanStatus)}
					className="rt-input min-h-[28px] w-full px-2 text-xs"
				>
					<option value="all">Any status</option>
					<option value="active">Active</option>
					<option value="stale">Stale</option>
					<option value="parked">Parked</option>
					<option value="done">Done</option>
					<option value="superseded">Superseded</option>
					<option value="dropped">Dropped</option>
					<option value="reference">Reference</option>
				</select>
				<select
					aria-label="Filter plans by commit state"
					value={props.commitFilter}
					onChange={(e) =>
						props.onChangeCommitFilter(e.target.value as "all" | "uncommitted" | "committed")
					}
					className="rt-input min-h-[28px] w-full px-2 text-xs"
				>
					<option value="all">All commits</option>
					<option value="uncommitted">Uncommitted</option>
					<option value="committed">Committed</option>
				</select>
				<label
					className="flex cursor-pointer items-center gap-2 px-1 text-[11.5px] text-[var(--text-2)]"
					title="Hide done, superseded, dropped, and parked plans from All Plans"
				>
					<input
						type="checkbox"
						checked={props.hideClosed}
						onChange={(e) => props.onChangeHideClosed(e.target.checked)}
						className="accent-[var(--accent)]"
					/>
					<span>Hide closed ({props.closedCount})</span>
				</label>
				<label className="flex cursor-pointer items-center gap-2 px-1 text-[11.5px] text-[var(--text-2)]">
					<input
						type="checkbox"
						checked={props.includeReference}
						onChange={(e) => props.onChangeIncludeReference(e.target.checked)}
						className="accent-[var(--accent)]"
					/>
					<span>Include reference</span>
				</label>
			</div>

			{props.availableTags.length > 0 && (
				<div className="min-h-0 flex-1 space-y-1 overflow-hidden border-t border-[var(--line)] pt-2">
					<div className="flex items-center justify-between px-2">
						<span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
							Topics
						</span>
						{props.selectedTags.length > 0 && (
							<button
								type="button"
								onClick={props.onClearTags}
								className="inline-flex items-center gap-0.5 text-[10px] text-[var(--accent-ink)] hover:underline"
							>
								<IconX size={10} />
								Clear
							</button>
						)}
					</div>
					<div className="space-y-0.5">
						{props.availableTags.slice(0, 6).map((tag) => {
							const active = props.selectedTags.includes(tag.slug);
							return (
								<button
									key={tag.slug}
									type="button"
									aria-current={active ? "true" : undefined}
									onClick={() => props.onToggleTag(tag.slug)}
									className="rt-rail-item min-h-[26px] text-xs"
								>
									<span className="flex min-w-0 items-center gap-1.5">
										<IconTag size={12} className="shrink-0 text-[var(--text-3)]" />
										<span className="truncate">{tag.slug}</span>
									</span>
									<span className="font-mono text-[10px] text-[var(--text-3)]">{tag.count}</span>
								</button>
							);
						})}
					</div>
				</div>
			)}
		</div>
	);
}
