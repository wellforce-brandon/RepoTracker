import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useState } from "react";
import { pullReviewSelectionKey } from "@/components/dashboard/PullReviewRow";
import { useRemoteJobs } from "@/hooks/useRemoteJobs";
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
	filterAndGroupPullReviewItems,
	type PullReviewBucket,
	partitionSelectedSafeItems,
} from "@/types/pull-review";
import type { BatchPullProgressPayload, BatchSafePullSummary } from "@/types/pull-safety";
import type { WorkerMachineSummary } from "@/types/worker";

interface UsePullReviewStateArgs {
	machines: MachineReposInput[];
	remoteMachines: WorkerMachineSummary[];
	localMachineId: string;
	workerConfigured: boolean;
	localSnapshotLoading: boolean;
	remoteLoading: boolean;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onReload: () => Promise<void>;
	onBusyChange: (label: string | null) => void;
}

export function usePullReviewState(args: UsePullReviewStateArgs) {
	const [machineFilter, setMachineFilter] = useState("all");
	const [bucketFilter, setBucketFilter] = useState<PullReviewBucket | "all">("all");
	const [query, setQuery] = useState("");
	const [deselected, setDeselected] = useState<Set<string>>(() => new Set());
	const [selectedKey, setSelectedKey] = useState<string | null>(null);
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [batchRunning, setBatchRunning] = useState(false);
	const [recheckRunning, setRecheckRunning] = useState(false);
	const [recheckError, setRecheckError] = useState<string | null>(null);
	const [progress, setProgress] = useState<BatchPullProgressPayload | null>(null);
	const [summary, setSummary] = useState<BatchSafePullSummary | null>(null);
	const [batchError, setBatchError] = useState<string | null>(null);

	const canQueueRemote = args.workerConfigured && args.remoteMachines.length > 0;
	const handleRemoteDone = useCallback(async () => {
		await args.onLoadAllMachines();
		await args.onReload();
	}, [args.onLoadAllMachines, args.onReload]);
	const remoteJobs = useRemoteJobs({ enabled: canQueueRemote, onJobCompleted: handleRemoteDone });

	useEffect(() => {
		if (!canQueueRemote || args.remoteLoading) return;
		const loadedRemote = args.machines.some(
			(m) => m.machineId !== args.localMachineId && m.repos.length > 0,
		);
		if (!loadedRemote) void args.onLoadAllMachines();
	}, [
		canQueueRemote,
		args.remoteLoading,
		args.machines,
		args.localMachineId,
		args.onLoadAllMachines,
	]);

	useEffect(() => {
		if (!batchRunning) args.onBusyChange(remoteJobs.busyLabel);
	}, [batchRunning, remoteJobs.busyLabel, args.onBusyChange]);
	useEffect(() => () => args.onBusyChange(null), [args.onBusyChange]);

	useEffect(() => {
		if (!batchRunning) return;
		let active = true;
		let unlisten: (() => void) | undefined;
		void listen<BatchPullProgressPayload>("pull_safety:batch_progress", (event) => {
			if (!active) return;
			setProgress(event.payload);
			args.onBusyChange(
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
	}, [batchRunning, args.onBusyChange]);

	const { items, counts } = useMemo(
		() => buildPullReviewItems(args.machines, args.localMachineId),
		[args.machines, args.localMachineId],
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
	const flatRows = useMemo(
		() =>
			filterAndGroupPullReviewItems(items, { machineFilter, bucketFilter, query }).flatMap(
				(g) => g.rows,
			),
		[items, machineFilter, bucketFilter, query],
	);

	const activeIdx = selectedKey
		? flatRows.findIndex((i) => pullReviewSelectionKey(i) === selectedKey)
		: flatRows.length > 0
			? 0
			: -1;
	const activeItem = activeIdx >= 0 ? (flatRows[activeIdx] ?? null) : null;
	const activeKey = activeItem ? pullReviewSelectionKey(activeItem) : null;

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
				args.onBusyChange(`Fast-forwarding ${localPaths.length} local safe repo(s)...`);
				setSummary(await batchSafeFastForwardRepos(localPaths));
				await args.onReload();
			}
			for (const grp of remoteGroups)
				await remoteJobs.queuePullSafe(grp.machineId, grp.repoKeys, false);
		} catch (err) {
			setBatchError(err instanceof Error ? err.message : String(err));
		} finally {
			setBatchRunning(false);
			setProgress(null);
			args.onBusyChange(remoteJobs.busyLabel);
		}
	}

	const isRefreshing =
		args.localSnapshotLoading || args.remoteLoading || recheckRunning || remoteJobs.queueing;
	const buttonMeta = getFetchRecheckButtonMeta({
		machineFilter,
		localMachineId: args.localMachineId,
		machines: args.machines,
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
				localMachineId: args.localMachineId,
				workerConfigured: args.workerConfigured,
				remoteMachines: args.remoteMachines,
			});
			const result = await executePullReviewRecheck({
				plan,
				remoteMachines: args.remoteMachines,
				onFetchLocalSnapshot: args.onFetchLocalSnapshot,
				onLoadAllMachines: args.onLoadAllMachines,
				queueRescan: remoteJobs.queueRescan,
				clearNotices: remoteJobs.clearNotices,
			});
			setRecheckError(result.errorMessage);
		} finally {
			setRecheckRunning(false);
		}
	}

	return {
		machineFilter,
		setMachineFilter,
		bucketFilter,
		setBucketFilter,
		query,
		setQuery,
		deselected,
		setDeselected,
		setSelectedKey,
		confirmOpen,
		setConfirmOpen,
		batchRunning,
		progress,
		summary,
		setSummary,
		batchError,
		canQueueRemote,
		remoteJobs,
		items,
		counts,
		selectableSafe,
		selectedSafe,
		localPaths,
		remoteGroups,
		remoteSelectedCount,
		flatRows,
		activeIdx,
		activeItem,
		activeKey,
		toggleKey,
		handleRunBatch,
		isRefreshing,
		buttonMeta,
		recheckDisabled,
		handleFetchRecheck,
		bannerError: combineBannerErrors(recheckError, remoteJobs.error),
	};
}
