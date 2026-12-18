import { IconCheck, IconGitPullRequest, IconLoader2 } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { workerCancelRemoteJob, workerCreateRemoteJob, workerGetRemoteJob } from "@/lib/tauri-jobs";
import { isActiveRemoteJob, parsePullSafeResult, type RemoteJob } from "@/types/remote-jobs";

interface RemotePullQueueActionProps {
	machineId: string;
	machineName?: string;
	repoKey: string;
	targetRef?: string | null;
	onCompleted?: () => Promise<void> | void;
}

export function RemotePullQueueAction({
	machineId,
	machineName,
	repoKey,
	targetRef,
	onCompleted,
}: RemotePullQueueActionProps) {
	const [confirming, setConfirming] = useState(false);
	const [job, setJob] = useState<RemoteJob | null>(null);
	const [queueing, setQueueing] = useState(false);
	const [warning, setWarning] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const labelName = machineName ?? machineId;
	const active = job !== null && isActiveRemoteJob(job);

	useEffect(() => {
		if (!job || !isActiveRemoteJob(job)) return;
		const id = window.setInterval(async () => {
			try {
				const detail = await workerGetRemoteJob(job.job_id);
				setJob(detail.job);
				if (!isActiveRemoteJob(detail.job) && detail.job.status === "succeeded") {
					await onCompleted?.();
				}
			} catch (err) {
				setError(err instanceof Error ? err.message : String(err));
			}
		}, 4000);
		return () => window.clearInterval(id);
	}, [job, onCompleted]);

	async function handleConfirm() {
		setQueueing(true);
		setError(null);
		setWarning(null);
		try {
			const res = await workerCreateRemoteJob({
				machineId,
				action: "pull_safe",
				repoKeys: [repoKey],
			});
			setJob(res.job);
			setWarning(res.warning);
			setConfirming(false);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setQueueing(false);
		}
	}

	async function handleCancel() {
		if (!job) return;
		try {
			const res = await workerCancelRemoteJob(job.job_id);
			setJob(res.job);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}

	const pullParsed = job?.action === "pull_safe" ? parsePullSafeResult(job.result) : null;

	return (
		<div className="space-y-2">
			{!active && !confirming && (
				<button
					type="button"
					disabled={queueing}
					onClick={() => setConfirming(true)}
					className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
				>
					<IconGitPullRequest size={14} />
					Queue Safe Fast-Forward on {labelName}
				</button>
			)}

			{confirming && !active && (
				<div className="space-y-2 rounded border border-success/40 bg-success/10 p-2.5 text-xs">
					<div className="text-foreground">
						Queue strict <code className="font-mono">--ff-only</code> to{" "}
						<code className="font-mono">{targetRef ?? "origin"}</code> on{" "}
						<strong>{labelName}</strong>? The target machine re-checks safety live before pulling.
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							disabled={queueing}
							onClick={() => void handleConfirm()}
							className="inline-flex items-center gap-1 rounded bg-success px-2.5 py-1 text-xs font-medium text-white hover:bg-success/90 disabled:opacity-50"
						>
							<IconCheck size={13} />
							{queueing ? "Queueing..." : "Confirm Queue"}
						</button>
						<button
							type="button"
							disabled={queueing}
							onClick={() => setConfirming(false)}
							className="rounded border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
						>
							Cancel
						</button>
					</div>
				</div>
			)}

			{active && job && (
				<div className="space-y-1.5 rounded border border-primary/30 bg-primary/10 p-2.5 text-xs text-primary">
					<div className="flex items-center justify-between gap-2">
						<span className="inline-flex items-center gap-1.5 font-medium">
							<IconLoader2 size={13} className="animate-spin" />
							{job.status === "running"
								? `Running on ${labelName}...`
								: `Queued for ${labelName}...`}
						</span>
						{job.status === "pending" && (
							<button
								type="button"
								onClick={() => void handleCancel()}
								className="rounded border border-primary/40 px-2 py-0.5 text-[11px] hover:bg-primary/15"
							>
								Cancel
							</button>
						)}
					</div>
					<div className="h-1.5 w-full overflow-hidden rounded-full bg-primary/20">
						<div className="animate-indeterminate-bar h-full w-1/3 rounded-full bg-primary" />
					</div>
				</div>
			)}

			{job && !active && job.status === "succeeded" && (
				<div className="rounded border border-success/40 bg-success/10 p-2 text-xs text-success">
					{pullParsed?.summary
						? `Done: ${pullParsed.summary.pulled_count} pulled, ${pullParsed.summary.skipped_count} skipped, ${pullParsed.summary.error_count} error(s).`
						: `Remote safe fast-forward succeeded on ${labelName}.`}
				</div>
			)}

			{job && !active && job.status !== "succeeded" && (
				<div className="rounded border border-warning/40 bg-warning/10 p-2 text-xs text-warning">
					Job {job.status}: {job.error_message ?? "Did not complete."}
				</div>
			)}

			{warning && <div className="text-[11px] text-warning">{warning}</div>}
			{error && <div className="text-[11px] text-destructive">{error}</div>}
		</div>
	);
}
