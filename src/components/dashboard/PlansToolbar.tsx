import {
	IconFilter,
	IconLoader2,
	IconRefresh,
	IconSearch,
	IconSparkles,
} from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { PlanStatus, WritablePlanStatus } from "@/types/cleanup";
import type { WorkerMachineSummary } from "@/types/worker";

const STATUS_FILTER_OPTIONS: Array<{ value: "all" | PlanStatus; label: string }> = [
	{ value: "all", label: "All statuses" },
	{ value: "active", label: "Active" },
	{ value: "stale", label: "Stale" },
	{ value: "unknown", label: "Unknown" },
	{ value: "done", label: "Done" },
	{ value: "parked", label: "Parked" },
	{ value: "dropped", label: "Dropped" },
	{ value: "reference", label: "Reference" },
];

interface PlansToolbarProps {
	mode: "all" | "triage";
	onChangeMode: (mode: "all" | "triage") => void;
	totalCount: number;
	triageCount: number;
	openCount: number;
	workerConfigured: boolean;
	machines: WorkerMachineSummary[];
	machineFilter: string;
	onChangeMachineFilter: (value: string) => void;
	statusFilter: "all" | PlanStatus;
	onChangeStatusFilter: (value: "all" | PlanStatus) => void;
	commitFilter: "all" | "uncommitted" | "committed";
	onChangeCommitFilter: (value: "all" | "uncommitted" | "committed") => void;
	openOnly: boolean;
	onToggleOpenOnly: () => void;
	includeReference: boolean;
	onChangeIncludeReference: (checked: boolean) => void;
	query: string;
	onChangeQuery: (value: string) => void;
	loading: boolean;
	onRefresh: () => void;
	selectedCount: number;
	visibleWritableCount: number;
	onToggleSelectAll: () => void;
	onRequestBulkWrite: (target: WritablePlanStatus | "inferred") => void;
	onOpenPrep?: () => void;
}

export function PlansToolbar(props: PlansToolbarProps) {
	const allSelected = props.selectedCount > 0 && props.selectedCount === props.visibleWritableCount;

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap items-center gap-2">
					<div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
						<button
							type="button"
							onClick={() => props.onChangeMode("all")}
							className={cn(
								"rounded-md px-2.5 py-1 font-medium transition-colors",
								props.mode === "all"
									? "bg-primary/15 text-primary"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							All plans ({props.totalCount})
						</button>
						<button
							type="button"
							onClick={() => props.onChangeMode("triage")}
							className={cn(
								"inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
								props.mode === "triage"
									? "bg-warning/20 text-warning"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							<IconFilter size={12} />
							Triage ({props.triageCount})
						</button>
					</div>

					{props.workerConfigured && (
						<select
							aria-label="Filter plans by machine"
							value={props.machineFilter}
							onChange={(e) => props.onChangeMachineFilter(e.target.value)}
							className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary"
						>
							<option value="all">All machines ({props.machines.length})</option>
							{props.machines.map((m) => (
								<option key={m.machine_id} value={m.machine_id}>
									{m.display_name}
								</option>
							))}
						</select>
					)}

					<select
						aria-label="Filter by plan status"
						value={props.statusFilter}
						onChange={(e) => props.onChangeStatusFilter(e.target.value as "all" | PlanStatus)}
						className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						{STATUS_FILTER_OPTIONS.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>

					<select
						aria-label="Filter by commit status"
						value={props.commitFilter}
						onChange={(e) =>
							props.onChangeCommitFilter(e.target.value as "all" | "uncommitted" | "committed")
						}
						className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						<option value="all">Committed & loose</option>
						<option value="uncommitted">Uncommitted only</option>
						<option value="committed">Committed only</option>
					</select>

					<button
						type="button"
						onClick={props.onToggleOpenOnly}
						className={cn(
							"rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
							props.openOnly
								? "border-primary bg-primary/15 text-primary"
								: "border-border bg-card text-muted-foreground hover:text-foreground",
						)}
					>
						Open tasks ({props.openCount})
					</button>

					<label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
						<input
							type="checkbox"
							checked={props.includeReference}
							onChange={(e) => props.onChangeIncludeReference(e.target.checked)}
							className="h-3.5 w-3.5 rounded border-border"
						/>
						Include reference & handoffs
					</label>
				</div>

				<div className="flex items-center gap-2">
					{props.onOpenPrep && (
						<button
							type="button"
							onClick={props.onOpenPrep}
							className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/20"
						>
							<IconSparkles size={14} />
							Prep Repos
						</button>
					)}
					<div className="relative">
						<IconSearch
							size={14}
							className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
						/>
						<input
							type="text"
							value={props.query}
							onChange={(e) => props.onChangeQuery(e.target.value)}
							placeholder="Search plans..."
							className="w-44 rounded-lg border border-border bg-card py-1.5 pl-8 pr-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
						/>
					</div>
					{props.workerConfigured && (
						<button
							type="button"
							disabled={props.loading}
							onClick={props.onRefresh}
							className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
						>
							{props.loading ? (
								<IconLoader2 size={14} className="animate-spin" />
							) : (
								<IconRefresh size={14} />
							)}
							Refresh
						</button>
					)}
				</div>
			</div>

			{props.mode === "triage" && (
				<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs">
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={props.onToggleSelectAll}
							className="rounded border border-border bg-card px-2 py-1 font-medium text-foreground hover:bg-muted"
						>
							{allSelected ? "Clear selection" : `Select local (${props.visibleWritableCount})`}
						</button>
						<span className="text-muted-foreground">
							{props.selectedCount} selected (sorted by inferred status and oldest first)
						</span>
					</div>
					<div className="flex flex-wrap items-center gap-1.5">
						<button
							type="button"
							disabled={props.selectedCount === 0}
							onClick={() => props.onRequestBulkWrite("inferred")}
							className="rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
						>
							Confirm inferred
						</button>
						<button
							type="button"
							disabled={props.selectedCount === 0}
							onClick={() => props.onRequestBulkWrite("done")}
							className="rounded border border-success/40 bg-success/15 px-2 py-1 font-medium text-success disabled:opacity-40"
						>
							Mark done
						</button>
						<button
							type="button"
							disabled={props.selectedCount === 0}
							onClick={() => props.onRequestBulkWrite("parked")}
							className="rounded border border-border bg-card px-2 py-1 font-medium text-foreground disabled:opacity-40"
						>
							Park
						</button>
						<button
							type="button"
							disabled={props.selectedCount === 0}
							onClick={() => props.onRequestBulkWrite("dropped")}
							className="rounded border border-destructive/40 bg-destructive/15 px-2 py-1 font-medium text-destructive disabled:opacity-40"
						>
							Drop
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
