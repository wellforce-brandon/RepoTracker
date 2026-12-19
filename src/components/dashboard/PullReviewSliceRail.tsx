import type { MachineReposInput } from "@/types/compare";
import {
	PULL_REVIEW_BUCKET_META,
	PULL_REVIEW_BUCKET_ORDER,
	type PullReviewBucket,
	type PullReviewItem,
} from "@/types/pull-review";

interface PullReviewSliceRailProps {
	bucketFilter: PullReviewBucket | "all";
	onChangeBucketFilter: (b: PullReviewBucket | "all") => void;
	machineFilter: string;
	onChangeMachineFilter: (m: string) => void;
	totalCount: number;
	items: PullReviewItem[];
	machines: MachineReposInput[];
}

export function PullReviewSliceRail({
	bucketFilter,
	onChangeBucketFilter,
	machineFilter,
	onChangeMachineFilter,
	totalCount,
	items,
	machines,
}: PullReviewSliceRailProps) {
	const bucketCount = (b: PullReviewBucket) => items.filter((i) => i.bucket === b).length;

	return (
		<div className="flex h-full flex-col gap-3">
			<div className="space-y-1">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Safety Buckets
				</div>
				<button
					type="button"
					aria-current={bucketFilter === "all" ? "true" : undefined}
					onClick={() => onChangeBucketFilter("all")}
					className="rt-rail-item"
				>
					<span>All Behind</span>
					<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
						{totalCount}
					</span>
				</button>
				{PULL_REVIEW_BUCKET_ORDER.map((b) => (
					<button
						key={b}
						type="button"
						aria-current={bucketFilter === b ? "true" : undefined}
						onClick={() => onChangeBucketFilter(b)}
						className="rt-rail-item"
					>
						<span className="truncate">{PULL_REVIEW_BUCKET_META[b].label}</span>
						<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
							{bucketCount(b)}
						</span>
					</button>
				))}
			</div>
			<div className="space-y-1 border-t border-[var(--line)] pt-2.5">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Machines
				</div>
				<button
					type="button"
					aria-current={machineFilter === "all" ? "true" : undefined}
					onClick={() => onChangeMachineFilter("all")}
					className="rt-rail-item"
				>
					<span>All Machines</span>
					<span className="font-mono text-[10px] text-[var(--text-3)]">{machines.length}</span>
				</button>
				{machines.map((m) => (
					<button
						key={m.machineId}
						type="button"
						aria-current={machineFilter === m.machineId ? "true" : undefined}
						onClick={() => onChangeMachineFilter(m.machineId)}
						className="rt-rail-item"
					>
						<span className="truncate">{m.displayName}</span>
						<span className="font-mono text-[10px] text-[var(--text-3)]">
							{items.filter((i) => i.machineId === m.machineId).length}
						</span>
					</button>
				))}
			</div>
		</div>
	);
}
