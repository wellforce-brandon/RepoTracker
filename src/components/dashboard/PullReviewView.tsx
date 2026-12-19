import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRemoteJobs } from "@/hooks/useRemoteJobs";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import {
	combineBannerErrors,
	executePullReviewRecheck,
	getFetchRecheckButtonMeta,
	planPullReviewRecheck,
} from "@/lib/pull-review-recheck";
import { batchSafeFastForwardRepos } from "@/lib/tauri";
import type { MachineReposInput } from "@/types/compare";
import {
	buildPullReviewItems,
	buildPullReviewKpiValues,
	filterAndGroupPullReviewItems,
	PULL_REVIEW_BUCKET_META,
	type PullReviewBucket,
	partitionSelectedSafeItems,
} from "@/types/pull-review";
import type { BatchPullProgressPayload, BatchSafePullSummary } from "@/types/pull-safety";
import type { WorkerMachineSummary } from "@/types/worker";
import { PullReviewBatchBar } from "./PullReviewBatchBar";
import { PullReviewFilters } from "./PullReviewFilters";
import { PullReviewRow, pullReviewSelectionKey } from "./PullReviewRow";
import { RemotePullJobsBanner } from "./RemotePullJobsBanner";

interface PullReviewViewProps {
	machines: MachineReposInput[];
	remoteMachines: WorkerMachineSummary[];
	localMachineId: string;
	workerConfigured: boolean;
	localSnapshotLoading: boolean;
	remoteLoading: boolean;
	onSelectRepo: (repo: RepoRow, machineId: string) => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onReload: () => Promise<void>;
	onBusyChange: (label: string | null) => void;
}

export function PullReviewView({
	machines,
	remoteMachines,
	localMachineId,
	workerConfigured,
	localSnapshotLoading,
	remoteLoading,
	onSelectRepo,
	onLoadAllMachines,
	onFetchLocalSnapshot,
	onReload,
	onBusyChange,
}: PullReviewViewProps) {
	const [machineFilter, setMachineFilter] = useState("all");
	const [bucketFilter, setBucketFilter] = useState<PullReviewBucket | "all">("all");
	const [query, setQuery] = useState("");
	const [deselected, setDeselected] = useState<Set<string>>(() => new Set());
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [batchRunning, setBatchRunning] = useState(false);
	const [recheckRunning, setRecheckRunning] = useState(false);
	const [recheckError, setRecheckError] = useState<string | null>(null);
	const [progress, setProgress] = useState<BatchPullProgressPayload | null>(null);
	const [summary, setSummary] = useState<BatchSafePullSummary | null>(null);
	const [batchError, setBatchError] = useState<string | null>(null);

	const canQueueRemote = workerConfigured && remoteMachines.length > 0;
	const handleRemoteDone = useCallback(async () => {
		await onLoadAllMachines();
		await onReload();
	}, [onLoadAllMachines, onReload]);
	const remoteJobs = useRemoteJobs({ enabled: canQueueRemote, onJobCompleted: handleRemoteDone });

	useEffect(() => {
		if (!canQueueRemote || remoteLoading) return;
		const loadedRemote = machines.some((m) => m.machineId !== localMachineId && m.repos.length > 0);
		if (!loadedRemote) void onLoadAllMachines();
	}, [canQueueRemote, remoteLoading, machines, localMachineId, onLoadAllMachines]);

	useEffect(() => {
		if (!batchRunning) onBusyChange(remoteJobs.busyLabel);
	}, [batchRunning, remoteJobs.busyLabel, onBusyChange]);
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
			unlisten?.();
		};
	}, [batchRunning, onBusyChange]);

	const { items, counts } = useMemo(
		() => buildPullReviewItems(machines, localMachineId),
		[machines, localMachineId],
	);
	const selectableSafe = useMemo(
		() =>
			items.filter(
				(i) =>
					i.bucket === "safe_fast_forward" &&
					(i.isLocal ? Boolean(i.repo.localPath) : canQueueRemote && Boolean(i.repo.repoKey)),
			),
		[items, canQueueRemote],
	);
	const selectedSafe = useMemo(
		() => selectableSafe.filter((i) => !deselected.has(pullReviewSelectionKey(i))),
		[selectableSafe, deselected],
	);
	const { localPaths, remoteGroups, remoteSelectedCount } = useMemo(
		() => partitionSelectedSafeItems(selectedSafe),
		[selectedSafe],
	);

	const grouped = useMemo(
		() => filterAndGroupPullReviewItems(items, { machineFilter, bucketFilter, query }),
		[items, machineFilter, bucketFilter, query],
	);

	function toggleKey(key: string) {
		setDeselected((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	}

	async function handleRunBatch() {
		if ((localPaths.length === 0 && remoteGroups.length === 0) || batchRunning) return;
		setBatchRunning(true);
		setConfirmOpen(false);
		setRecheckError(null);
		setBatchError(null);
		setSummary(null);
		try {
			if (localPaths.length > 0) {
				onBusyChange(`Fast-forwarding ${localPaths.length} local safe repo(s)...`);
				setSummary(await batchSafeFastForwardRepos(localPaths));
				await onReload();
			}
			for (const grp of remoteGroups) {
				await remoteJobs.queuePullSafe(grp.machineId, grp.repoKeys, false);
			}
		} catch (err) {
			setBatchError(err instanceof Error ? err.message : String(err));
		} finally {
			setBatchRunning(false);
			setProgress(null);
			onBusyChange(remoteJobs.busyLabel);
		}
	}

	const isRefreshing =
		localSnapshotLoading || remoteLoading || recheckRunning || remoteJobs.queueing;
	const buttonMeta = getFetchRecheckButtonMeta({
		machineFilter,
		localMachineId,
		machines,
		canQueueRemote,
		isRefreshing,
		queueingRemote: remoteJobs.queueing,
	});
	const recheckDisabled = isRefreshing || batchRunning || buttonMeta.disabledByConfig;

	async function handleFetchRecheck() {
		if (recheckDisabled) return;
		setRecheckRunning(true);
		setRecheckError(null);
		try {
			const plan = planPullReviewRecheck({
				machineFilter,
				localMachineId,
				workerConfigured,
				remoteMachines,
			});
			const result = await executePullReviewRecheck({
				plan,
				remoteMachines,
				onFetchLocalSnapshot,
				onLoadAllMachines,
				queueRescan: remoteJobs.queueRescan,
				clearNotices: remoteJobs.clearNotices,
			});
			setRecheckError(result.errorMessage);
		} finally {
			setRecheckRunning(false);
		}
	}

	const bannerError = combineBannerErrors(recheckError, remoteJobs.error);
	const kpiValues = buildPullReviewKpiValues(counts);

	return (
		<div className="flex h-full flex-col gap-4 overflow-hidden">
			<PullReviewFilters
				kpiValues={kpiValues}
				bucketFilter={bucketFilter}
				onBucketFilterChange={setBucketFilter}
				machines={machines}
				machineFilter={machineFilter}
				onMachineFilterChange={setMachineFilter}
				query={query}
				onQueryChange={setQuery}
				isRefreshing={isRefreshing}
				disabled={recheckDisabled}
				refreshButtonLabel={buttonMeta.label}
				refreshButtonTitle={buttonMeta.title}
				onFetchRecheckAll={() => void handleFetchRecheck()}
			/>

			<PullReviewBatchBar
				totalSafeCount={selectableSafe.length}
				localSelectedCount={localPaths.length}
				remoteSelectedCount={remoteSelectedCount}
				remoteMachineBreakdown={remoteGroups}
				selectedNames={selectedSafe.map((i) => i.repo.name)}
				confirmOpen={confirmOpen}
				batchRunning={batchRunning}
				progress={progress}
				summary={summary}
				batchError={batchError}
				onSelectAll={() => setDeselected(new Set())}
				onClearSelection={() => setDeselected(new Set(selectableSafe.map(pullReviewSelectionKey)))}
				onOpenConfirm={() => setConfirmOpen(true)}
				onCancelConfirm={() => setConfirmOpen(false)}
				onConfirmBatch={() => void handleRunBatch()}
				onDismissSummary={() => setSummary(null)}
			/>
			<RemotePullJobsBanner
				activeJobs={remoteJobs.activeJobs}
				recentDoneJobs={remoteJobs.recentDoneJobs}
				warning={remoteJobs.warning}
				error={bannerError}
				onCancelJob={(id) => void remoteJobs.cancelJob(id)}
				onDismissJob={remoteJobs.dismissJob}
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
								{rows.map((item) => {
									const rowKey = `${item.machineId}:${item.repo.repoKey ?? item.repo.localPath ?? item.repo.id}`;
									return (
										<PullReviewRow
											key={rowKey}
											item={item}
											showMachine={machineFilter === "all" && machines.length > 1}
											canQueueRemote={canQueueRemote}
											selected={!deselected.has(pullReviewSelectionKey(item))}
											disabled={batchRunning}
											onToggleSelect={toggleKey}
											onInspect={onSelectRepo}
											onQueueRemoteT3Handoff={remoteJobs.queueT3Handoff}
										/>
									);
								})}
							</div>
						</section>
					))}
				</div>
			)}
		</div>
	);
}
