import { IconRefresh, IconSearch } from "@tabler/icons-react";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { batchSafeFastForwardRepos } from "@/lib/tauri";
import type { MachineReposInput } from "@/types/compare";
import {
	buildPullReviewItems,
	PULL_REVIEW_BUCKET_META,
	PULL_REVIEW_BUCKET_ORDER,
	type PullReviewBucket,
} from "@/types/pull-review";
import type { BatchPullProgressPayload, BatchSafePullSummary } from "@/types/pull-safety";
import { PullReviewBatchBar } from "./PullReviewBatchBar";
import { PullReviewRow } from "./PullReviewRow";

interface PullReviewViewProps {
	machines: MachineReposInput[];
	localMachineId: string;
	workerConfigured: boolean;
	hasRemoteMachines: boolean;
	localSnapshotLoading: boolean;
	remoteLoading: boolean;
	onSelectRepo: (repo: RepoRow, machineId: string) => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchRecheckAll: () => Promise<void>;
	onReload: () => Promise<void>;
	onBusyChange: (label: string | null) => void;
}

export function PullReviewView({
	machines,
	localMachineId,
	workerConfigured,
	hasRemoteMachines,
	localSnapshotLoading,
	remoteLoading,
	onSelectRepo,
	onLoadAllMachines,
	onFetchRecheckAll,
	onReload,
	onBusyChange,
}: PullReviewViewProps) {
	const [machineFilter, setMachineFilter] = useState("all");
	const [bucketFilter, setBucketFilter] = useState<PullReviewBucket | "all">("all");
	const [query, setQuery] = useState("");
	const [deselected, setDeselected] = useState<Set<string>>(() => new Set());
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [batchRunning, setBatchRunning] = useState(false);
	const [progress, setProgress] = useState<BatchPullProgressPayload | null>(null);
	const [summary, setSummary] = useState<BatchSafePullSummary | null>(null);
	const [batchError, setBatchError] = useState<string | null>(null);

	useEffect(() => {
		if (!workerConfigured || !hasRemoteMachines || remoteLoading) return;
		const loadedRemote = machines.some((m) => m.machineId !== localMachineId && m.repos.length > 0);
		if (!loadedRemote) void onLoadAllMachines();
	}, [
		workerConfigured,
		hasRemoteMachines,
		remoteLoading,
		machines,
		localMachineId,
		onLoadAllMachines,
	]);

	useEffect(() => () => onBusyChange(null), [onBusyChange]);

	useEffect(() => {
		if (!batchRunning) return;
		let active = true;
		let unlisten: (() => void) | undefined;
		void listen<BatchPullProgressPayload>("pull_safety:batch_progress", (event) => {
			if (!active) return;
			setProgress(event.payload);
			onBusyChange(
				`Fast-forwarding ${event.payload.index + 1}/${event.payload.total}: ${event.payload.name}`,
			);
		}).then((fn) => {
			if (active) unlisten = fn;
			else fn();
		});
		return () => {
			active = false;
			if (unlisten) unlisten();
		};
	}, [batchRunning, onBusyChange]);

	const { items, counts } = useMemo(
		() => buildPullReviewItems(machines, localMachineId),
		[machines, localMachineId],
	);
	const localSafeItems = useMemo(
		() =>
			items.filter(
				(i) => i.isLocal && i.bucket === "safe_fast_forward" && Boolean(i.repo.localPath),
			),
		[items],
	);
	const selectedLocalSafe = useMemo(
		() => localSafeItems.filter((i) => i.repo.localPath && !deselected.has(i.repo.localPath)),
		[localSafeItems, deselected],
	);
	const selectedPaths = useMemo(
		() => selectedLocalSafe.map((i) => i.repo.localPath).filter((p): p is string => Boolean(p)),
		[selectedLocalSafe],
	);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return items.filter((item) => {
			if (machineFilter !== "all" && item.machineId !== machineFilter) return false;
			if (bucketFilter !== "all" && item.bucket !== bucketFilter) return false;
			if (q && !item.repo.name.toLowerCase().includes(q) && !item.reason.toLowerCase().includes(q))
				return false;
			return true;
		});
	}, [items, machineFilter, bucketFilter, query]);

	const grouped = useMemo(
		() =>
			PULL_REVIEW_BUCKET_ORDER.map((bucket) => ({
				bucket,
				rows: filtered.filter((item) => item.bucket === bucket),
			})).filter((g) => g.rows.length > 0),
		[filtered],
	);

	function togglePath(path: string) {
		setDeselected((prev) => {
			const next = new Set(prev);
			if (next.has(path)) next.delete(path);
			else next.add(path);
			return next;
		});
	}

	async function handleRunBatch() {
		if (selectedPaths.length === 0 || batchRunning) return;
		setBatchRunning(true);
		setConfirmOpen(false);
		setBatchError(null);
		setSummary(null);
		onBusyChange(`Fast-forwarding ${selectedPaths.length} safe repo(s)...`);
		try {
			const res = await batchSafeFastForwardRepos(selectedPaths);
			setSummary(res);
			await onReload();
		} catch (err) {
			setBatchError(err instanceof Error ? err.message : String(err));
		} finally {
			setBatchRunning(false);
			setProgress(null);
			onBusyChange(null);
		}
	}

	const isRefreshing = localSnapshotLoading || remoteLoading;
	const kpiValues: Record<PullReviewBucket, number> = {
		safe_fast_forward: counts.safeFastForward,
		needs_stash: counts.needsStash,
		blocked: counts.blocked,
		diverged_or_branch: counts.divergedOrBranch,
	};

	return (
		<div className="flex h-full flex-col gap-4 overflow-hidden">
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{PULL_REVIEW_BUCKET_ORDER.map((bucket) => {
					const meta = PULL_REVIEW_BUCKET_META[bucket];
					const active = bucketFilter === bucket;
					return (
						<button
							key={bucket}
							type="button"
							onClick={() => setBucketFilter(active ? "all" : bucket)}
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
						onChange={(e) => setMachineFilter(e.target.value)}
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
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Filter repos..."
							className="w-48 rounded-lg border border-border bg-card py-1.5 pl-8 pr-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
						/>
					</div>
				</div>
				<button
					type="button"
					disabled={isRefreshing || batchRunning}
					onClick={() => void onFetchRecheckAll()}
					className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
				>
					<IconRefresh size={14} className={isRefreshing ? "animate-spin" : ""} />
					{isRefreshing ? "Refreshing..." : "Fetch & Recheck All"}
				</button>
			</div>

			<PullReviewBatchBar
				localSafeCount={localSafeItems.length}
				selectedCount={selectedPaths.length}
				selectedNames={selectedLocalSafe.map((i) => i.repo.name)}
				confirmOpen={confirmOpen}
				batchRunning={batchRunning}
				progress={progress}
				summary={summary}
				batchError={batchError}
				onSelectAll={() => setDeselected(new Set())}
				onClearSelection={() =>
					setDeselected(
						new Set(
							localSafeItems.map((i) => i.repo.localPath).filter((p): p is string => Boolean(p)),
						),
					)
				}
				onOpenConfirm={() => setConfirmOpen(true)}
				onCancelConfirm={() => setConfirmOpen(false)}
				onConfirmBatch={() => void handleRunBatch()}
				onDismissSummary={() => setSummary(null)}
			/>

			{grouped.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">
					{counts.total === 0
						? "All loaded repositories are up to date."
						: "No behind repositories match the current filters."}
				</div>
			) : (
				<div className="flex-1 space-y-4 overflow-auto pr-1">
					{grouped.map(({ bucket, rows }) => (
						<section key={bucket} className="space-y-2">
							<div className="flex items-center justify-between border-b border-border pb-1">
								<h2
									className={cn(
										"text-xs font-semibold uppercase",
										PULL_REVIEW_BUCKET_META[bucket].toneCls,
									)}
								>
									{PULL_REVIEW_BUCKET_META[bucket].label}
								</h2>
								<span className="text-xs text-muted-foreground">{rows.length}</span>
							</div>
							<div className="divide-y divide-border rounded-lg border border-border bg-card">
								{rows.map((item) => (
									<PullReviewRow
										key={`${item.machineId}:${item.repo.repoKey ?? item.repo.localPath ?? item.repo.id}`}
										item={item}
										showMachine={machineFilter === "all" && machines.length > 1}
										selected={Boolean(item.repo.localPath && !deselected.has(item.repo.localPath))}
										disabled={batchRunning}
										onToggleSelect={togglePath}
										onInspect={onSelectRepo}
									/>
								))}
							</div>
						</section>
					))}
				</div>
			)}
		</div>
	);
}
