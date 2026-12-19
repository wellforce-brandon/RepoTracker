import { IconRefresh, IconSearch } from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { MachineReposInput } from "@/types/compare";
import {
	PULL_REVIEW_BUCKET_META,
	PULL_REVIEW_BUCKET_ORDER,
	type PullReviewBucket,
} from "@/types/pull-review";

interface PullReviewFiltersProps {
	kpiValues: Record<PullReviewBucket, number>;
	bucketFilter: PullReviewBucket | "all";
	onBucketFilterChange: (next: PullReviewBucket | "all") => void;
	machines: MachineReposInput[];
	machineFilter: string;
	onMachineFilterChange: (next: string) => void;
	query: string;
	onQueryChange: (next: string) => void;
	isRefreshing: boolean;
	disabled: boolean;
	refreshButtonLabel?: string;
	refreshButtonTitle?: string;
	onFetchRecheckAll: () => void;
}

export function PullReviewFilters({
	kpiValues,
	bucketFilter,
	onBucketFilterChange,
	machines,
	machineFilter,
	onMachineFilterChange,
	query,
	onQueryChange,
	isRefreshing,
	disabled,
	refreshButtonLabel,
	refreshButtonTitle,
	onFetchRecheckAll,
}: PullReviewFiltersProps) {
	return (
		<>
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{PULL_REVIEW_BUCKET_ORDER.map((bucket) => {
					const meta = PULL_REVIEW_BUCKET_META[bucket];
					const active = bucketFilter === bucket;
					return (
						<button
							key={bucket}
							type="button"
							onClick={() => onBucketFilterChange(active ? "all" : bucket)}
							className={cn(
								"rounded-lg border border-border bg-card px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40",
								active && meta.activeCls,
							)}
						>
							<div className="text-[11px] font-medium text-muted-foreground">{meta.short}</div>
							<div className={cn("mt-0.5 font-mono text-xl font-bold", meta.toneCls)}>
								{kpiValues[bucket]}
							</div>
						</button>
					);
				})}
			</div>

			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap items-center gap-2">
					<select
						aria-label="Filter by machine"
						value={machineFilter}
						onChange={(e) => onMachineFilterChange(e.target.value)}
						className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						<option value="all">All machines ({machines.length})</option>
						{machines.map((m) => (
							<option key={m.machineId} value={m.machineId}>
								{m.displayName}
							</option>
						))}
					</select>
					<div className="relative">
						<IconSearch
							size={14}
							className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
						/>
						<input
							type="text"
							value={query}
							onChange={(e) => onQueryChange(e.target.value)}
							placeholder="Filter repos..."
							className="w-48 rounded-lg border border-border bg-card py-1.5 pl-8 pr-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
						/>
					</div>
				</div>
				<button
					type="button"
					disabled={disabled}
					title={refreshButtonTitle}
					onClick={onFetchRecheckAll}
					className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
				>
					<IconRefresh size={14} className={isRefreshing ? "animate-spin" : ""} />
					{refreshButtonLabel ?? (isRefreshing ? "Refreshing..." : "Fetch & Recheck All")}
				</button>
			</div>
		</>
	);
}
