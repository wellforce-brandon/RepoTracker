import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	workerCancelRemoteJob,
	workerCreateRemoteJob,
	workerListRemoteJobs,
} from "@/lib/tauri-jobs";
import { isActiveRemoteJob, type RemoteJob, type RemoteJobStatus } from "@/types/remote-jobs";

export interface QueueRemoteJobOptions {
	preserveNotices?: boolean;
}

export function shouldTriggerJobCompleted(status: RemoteJobStatus): boolean {
	return (
		status === "succeeded" ||
		status === "partial" ||
		status === "failed" ||
		status === "completed_late"
	);
}

export function mergeJobWarning(
	prev: string | null,
	next: string | null,
	preserveNotices: boolean,
): string | null {
	if (!next) return preserveNotices ? prev : null;
	if (!preserveNotices || !prev) return next;
	if (prev.includes(next)) return prev;
	return `${prev} ${next}`;
}

interface UseRemoteJobsArgs {
	enabled: boolean;
	machineId?: string;
	onJobCompleted?: (job: RemoteJob) => Promise<void> | void;
}

export function useRemoteJobs({ enabled, machineId, onJobCompleted }: UseRemoteJobsArgs) {
	const [jobs, setJobs] = useState<RemoteJob[]>([]);
	const [trackedDoneIds, setTrackedDoneIds] = useState<Set<string>>(() => new Set());
	const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
	const [error, setError] = useState<string | null>(null);
	const [warning, setWarning] = useState<string | null>(null);
	const [queueingCount, setQueueingCount] = useState(0);
	const queueing = queueingCount > 0;

	const prevActiveIdsRef = useRef<Set<string>>(new Set());
	const onCompletedRef = useRef(onJobCompleted);
	onCompletedRef.current = onJobCompleted;

	const refreshJobs = useCallback(async () => {
		if (!enabled) {
			setJobs([]);
			prevActiveIdsRef.current = new Set();
			return;
		}
		try {
			const res = await workerListRemoteJobs({ machineId, limit: 15 });
			setJobs(res.jobs);

			const newlyFinished: RemoteJob[] = [];
			const nextActive = new Set<string>();
			for (const job of res.jobs) {
				if (isActiveRemoteJob(job)) {
					nextActive.add(job.job_id);
				} else if (prevActiveIdsRef.current.has(job.job_id)) {
					newlyFinished.push(job);
				}
			}
			prevActiveIdsRef.current = nextActive;

			if (newlyFinished.length > 0) {
				setTrackedDoneIds((prev) => {
					const next = new Set(prev);
					for (const j of newlyFinished) next.add(j.job_id);
					return next;
				});
				for (const finished of newlyFinished) {
					if (shouldTriggerJobCompleted(finished.status)) {
						await onCompletedRef.current?.(finished);
					}
				}
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}, [enabled, machineId]);

	useEffect(() => {
		void refreshJobs();
	}, [refreshJobs]);

	const activeJobs = useMemo(() => jobs.filter(isActiveRemoteJob), [jobs]);
	const recentDoneJobs = useMemo(
		() =>
			jobs.filter(
				(j) => !isActiveRemoteJob(j) && trackedDoneIds.has(j.job_id) && !dismissedIds.has(j.job_id),
			),
		[jobs, trackedDoneIds, dismissedIds],
	);

	useEffect(() => {
		if (!enabled || activeJobs.length === 0) return;
		const id = window.setInterval(() => {
			void refreshJobs();
		}, 4000);
		return () => window.clearInterval(id);
	}, [enabled, activeJobs.length, refreshJobs]);

	const clearNotices = useCallback(() => {
		setError(null);
		setWarning(null);
	}, []);

	const queuePullSafe = useCallback(
		async (targetMachineId: string, repoKeys?: string[], fetch = false) => {
			setQueueingCount((c) => c + 1);
			setError(null);
			setWarning(null);
			try {
				const res = await workerCreateRemoteJob({
					machineId: targetMachineId,
					action: "pull_safe",
					repoKeys,
					fetch,
				});
				if (res.warning) setWarning(res.warning);
				prevActiveIdsRef.current.add(res.job.job_id);
				setJobs((prev) => [res.job, ...prev.filter((j) => j.job_id !== res.job.job_id)]);
				return res.job;
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				setError(msg);
				throw err;
			} finally {
				setQueueingCount((c) => Math.max(0, c - 1));
			}
		},
		[],
	);

	const queueRescan = useCallback(
		async (targetMachineId: string, fetch = true, options?: QueueRemoteJobOptions) => {
			const preserveNotices = options?.preserveNotices === true;
			setQueueingCount((c) => c + 1);
			if (!preserveNotices) {
				setError(null);
				setWarning(null);
			}
			try {
				const res = await workerCreateRemoteJob({
					machineId: targetMachineId,
					action: "rescan",
					fetch,
				});
				setWarning((prev) => mergeJobWarning(prev, res.warning, preserveNotices));
				prevActiveIdsRef.current.add(res.job.job_id);
				setJobs((prev) => [res.job, ...prev.filter((j) => j.job_id !== res.job.job_id)]);
				return res.job;
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				if (!preserveNotices) {
					setError(msg);
				}
				throw err;
			} finally {
				setQueueingCount((c) => Math.max(0, c - 1));
			}
		},
		[],
	);

	const queueT3Handoff = useCallback(
		async (args: {
			targetMachineId: string;
			repoKey: string;
			title?: string;
			handoffDir?: string;
			saveHandoffFile?: boolean;
			provider?: string;
			model?: string;
		}) => {
			setQueueingCount((c) => c + 1);
			setError(null);
			setWarning(null);
			try {
				const res = await workerCreateRemoteJob({
					machineId: args.targetMachineId,
					action: "launch_t3_handoff",
					repoKey: args.repoKey,
					title: args.title,
					handoffDir: args.handoffDir,
					saveHandoffFile: args.saveHandoffFile,
					provider: args.provider,
					model: args.model,
				});
				if (res.warning) setWarning(res.warning);
				prevActiveIdsRef.current.add(res.job.job_id);
				setJobs((prev) => [res.job, ...prev.filter((j) => j.job_id !== res.job.job_id)]);
				return res.job;
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				setError(msg);
				throw err;
			} finally {
				setQueueingCount((c) => Math.max(0, c - 1));
			}
		},
		[],
	);

	const cancelJob = useCallback(
		async (jobId: string) => {
			setError(null);
			try {
				await workerCancelRemoteJob(jobId);
				await refreshJobs();
			} catch (err) {
				setError(err instanceof Error ? err.message : String(err));
			}
		},
		[refreshJobs],
	);

	const dismissJob = useCallback((jobId: string) => {
		setDismissedIds((prev) => {
			const next = new Set(prev);
			next.add(jobId);
			return next;
		});
	}, []);

	const busyLabel = useMemo(() => {
		if (queueing) return "Queueing remote job...";
		const first = activeJobs[0];
		if (!first) return null;
		const verb =
			first.action === "pull_safe"
				? "safe pull"
				: first.action === "launch_t3_handoff"
					? "T3 handoff"
					: first.action === "self_update"
						? first.payload.check_only
							? "update check"
							: "self-update"
						: "rescan";
		const state = first.status === "running" ? "Running" : "Waiting for agent";
		return `${state}: ${verb} on ${first.machine_id}${activeJobs.length > 1 ? ` (+${activeJobs.length - 1})` : ""}...`;
	}, [queueing, activeJobs]);

	return {
		activeJobs,
		recentDoneJobs,
		busyLabel,
		queueing,
		error,
		warning,
		clearNotices,
		queuePullSafe,
		queueRescan,
		queueT3Handoff,
		cancelJob,
		dismissJob,
		refreshJobs,
	};
}
