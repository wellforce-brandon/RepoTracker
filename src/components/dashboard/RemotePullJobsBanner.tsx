import { IconCheck, IconExternalLink, IconLoader2, IconX } from "@tabler/icons-react";
import { openT3Link } from "@/lib/tauri-t3";
import {
	parsePullSafeResult,
	parseRescanResult,
	parseSelfUpdateResult,
	parseT3HandoffResult,
	type RemoteJob,
} from "@/types/remote-jobs";

interface RemotePullJobsBannerProps {
	activeJobs: RemoteJob[];
	recentDoneJobs: RemoteJob[];
	warning?: string | null;
	error?: string | null;
	onCancelJob: (jobId: string) => void;
	onDismissJob: (jobId: string) => void;
}

function summarizeJobResult(job: RemoteJob): string {
	if (job.status === "failed") return job.error_message ?? "Remote job failed.";
	if (job.status === "expired") return "Expired before the machine agent claimed it.";
	if (job.status === "cancelled") return "Cancelled before execution.";
	const latePrefix = job.status === "completed_late" ? "Completed after timeout: " : "";
	const partialPrefix = job.status === "partial" ? "Partial: " : "";
	if (job.action === "pull_safe") {
		const parsed = parsePullSafeResult(job.result);
		if (parsed?.summary) {
			const s = parsed.summary;
			return `${latePrefix}${partialPrefix}${s.pulled_count} pulled, ${s.skipped_count} skipped, ${s.error_count} error(s)${parsed.snapshot_pushed ? " (snapshot synced)" : ""}`;
		}
		return job.error_message
			? `${latePrefix}${partialPrefix}${job.error_message}`
			: `${latePrefix}${partialPrefix}Safe fast-forward job completed.`;
	}
	if (job.action === "launch_t3_handoff") {
		const parsed = parseT3HandoffResult(job.result);
		const label = parsed?.repo_name ?? job.payload.repo_key ?? "repository";
		return `${latePrefix}Opened T3 Code thread for ${label}.`;
	}
	if (job.action === "self_update") {
		const parsed = parseSelfUpdateResult(job.result);
		if (parsed?.up_to_date) {
			const ver = parsed.current_version ? ` (v${parsed.current_version})` : "";
			return `${latePrefix}Already up to date${ver}.`;
		}
		if (parsed?.check_only) {
			if (parsed.available_version) {
				return `${latePrefix}Update available: v${parsed.available_version}.`;
			}
			if (typeof parsed.behind_commits === "number") {
				return `${latePrefix}${parsed.behind_commits} commit(s) behind origin/main.`;
			}
			return `${latePrefix}Update check completed.`;
		}
		if (parsed?.installing && parsed.target_version) {
			return `${latePrefix}Installing update v${parsed.target_version} and restarting.`;
		}
		if (parsed?.updated) {
			return `${latePrefix}Updated CLI (${parsed.pulled_commits ?? 0} commit(s) pulled).`;
		}
		return job.error_message
			? `${latePrefix}${job.error_message}`
			: `${latePrefix}Self-update completed.`;
	}
	const rescan = parseRescanResult(job.result);
	if (rescan && typeof rescan.repo_count === "number") {
		return `${latePrefix}Scanned ${rescan.repo_count} repo(s) (${rescan.error_count ?? 0} error(s)).`;
	}
	return job.error_message ? `${latePrefix}${job.error_message}` : `${latePrefix}Rescan completed.`;
}

export function RemotePullJobsBanner({
	activeJobs,
	recentDoneJobs,
	warning,
	error,
	onCancelJob,
	onDismissJob,
}: RemotePullJobsBannerProps) {
	if (activeJobs.length === 0 && recentDoneJobs.length === 0 && !warning && !error) {
		return null;
	}

	return (
		<div className="space-y-2">
			{activeJobs.map((job) => {
				const repoCount = job.payload.repo_keys?.length;
				const actionLabel =
					job.action === "pull_safe"
						? repoCount
							? `Safe fast-forward (${repoCount} repo${repoCount === 1 ? "" : "s"})`
							: "Safe fast-forward (all clean)"
						: job.action === "launch_t3_handoff"
							? `T3 Code handoff (${job.payload.repo_key ?? "repo"})`
							: job.action === "self_update"
								? job.payload.check_only
									? "Remote update check"
									: "Remote self-update"
								: job.payload.fetch
									? "Remote fetch & rescan"
									: "Remote rescan";
				const statusText =
					job.status === "running"
						? `Running on ${job.machine_id}...`
						: "Queued (waiting for 30s agent poll)...";
				return (
					<div
						key={job.job_id}
						className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs"
					>
						<div className="flex flex-wrap items-center justify-between gap-2 text-primary">
							<span className="inline-flex items-center gap-1.5 font-medium">
								<IconLoader2 size={13} className="animate-spin" />
								<span>
									{job.machine_id}: {actionLabel}
								</span>
							</span>
							<div className="flex items-center gap-2">
								<span className="text-[11px] text-primary/90">{statusText}</span>
								{job.status === "pending" && (
									<button
										type="button"
										onClick={() => onCancelJob(job.job_id)}
										className="rounded border border-primary/40 px-2 py-0.5 text-[11px] hover:bg-primary/15"
									>
										Cancel
									</button>
								)}
							</div>
						</div>
						<div className="h-1.5 w-full overflow-hidden rounded-full bg-primary/20">
							<div className="animate-indeterminate-bar h-full w-1/3 rounded-full bg-primary" />
						</div>
					</div>
				);
			})}

			{recentDoneJobs.map((job) => {
				const pullParsed = job.action === "pull_safe" ? parsePullSafeResult(job.result) : null;
				const t3Parsed =
					job.action === "launch_t3_handoff" ? parseT3HandoffResult(job.result) : null;
				const ok = job.status === "succeeded";
				const isWarn = job.status === "partial" || job.status === "completed_late";
				return (
					<div
						key={job.job_id}
						className={
							ok
								? "space-y-1.5 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs"
								: isWarn
									? "space-y-1.5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs"
									: "space-y-1.5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs"
						}
					>
						<div className="flex items-center justify-between gap-2">
							<span
								className={
									ok
										? "inline-flex items-center gap-1.5 font-medium text-success"
										: "font-medium text-warning"
								}
							>
								{ok && <IconCheck size={13} />}
								{job.machine_id} ({job.action}): {summarizeJobResult(job)}
							</span>
							<button
								type="button"
								aria-label="Dismiss remote job result"
								onClick={() => onDismissJob(job.job_id)}
								className="text-muted-foreground hover:text-foreground"
							>
								<IconX size={14} />
							</button>
						</div>
						{pullParsed?.summary?.results && pullParsed.summary.results.length > 0 && (
							<ul className="max-h-24 space-y-0.5 overflow-auto font-mono text-[11px] text-muted-foreground">
								{pullParsed.summary.results.map((r) => (
									<li key={`${job.job_id}:${r.name}:${r.path}`} className="truncate">
										[{r.status}] {r.name}: {r.message}
									</li>
								))}
							</ul>
						)}
						{t3Parsed?.link && (
							<button
								type="button"
								onClick={() => void openT3Link(t3Parsed.link ?? "")}
								className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
							>
								<IconExternalLink size={12} />
								Open in T3 Code
							</button>
						)}
					</div>
				);
			})}

			{warning && (
				<div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
					{warning}
				</div>
			)}

			{error && (
				<div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
					{error}
				</div>
			)}
		</div>
	);
}
