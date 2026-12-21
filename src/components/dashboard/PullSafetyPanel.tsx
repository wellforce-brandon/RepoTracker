import {
	IconAlertCircle,
	IconGitPullRequest,
	IconRefresh,
	IconShieldCheck,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { needsResolutionHandoff } from "@/lib/repo-handoff";
import {
	reviewRepoPullSafety,
	safeFastForwardRepo,
	safeStashAndFastForwardRepo,
} from "@/lib/tauri";
import {
	getVerdictMeta,
	type PullSafetyReport,
	type SafePullOutcome,
	type VerdictTone,
} from "@/types/pull-safety";
import { PullHandoffBar } from "./PullHandoffBar";
import { PullSafetyActions } from "./PullSafetyActions";
import { PullSafetyFileList } from "./PullSafetyFileList";
import { RemotePullQueueAction } from "./RemotePullQueueAction";

interface PullSafetyPanelProps {
	repo: RepoRow;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	workerConfigured?: boolean;
	onReload?: () => Promise<void> | void;
	onBusyChange?: (label: string | null) => void;
}

const VERDICT_BADGE_CLASSES: Record<VerdictTone, string> = {
	success: "bg-success/20 text-success",
	warning: "bg-warning/20 text-warning",
	destructive: "bg-destructive/20 text-destructive",
	muted: "bg-muted text-muted-foreground",
};

export function PullSafetyPanel({
	repo,
	machineId,
	machineName,
	machineOs,
	workerConfigured = false,
	onReload,
	onBusyChange,
}: PullSafetyPanelProps) {
	const { isEveryday } = useExperienceMode();
	const [overrideReport, setOverrideReport] = useState<PullSafetyReport | null>(null);
	const [busyAction, setBusyAction] = useState<"recheck" | "ff" | "stash" | null>(null);
	const [confirmMode, setConfirmMode] = useState<"ff" | "stash" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [outcomeBanner, setOutcomeBanner] = useState<SafePullOutcome | null>(null);

	useEffect(() => {
		return () => {
			onBusyChange?.(null);
		};
	}, [onBusyChange]);

	const report = overrideReport ?? repo.pullSafety ?? null;
	const canActLocally = !repo.isRemote && Boolean(repo.localPath);
	const localPath = repo.localPath;

	async function handleRecheck() {
		if (!localPath || busyAction) return;
		setBusyAction("recheck");
		onBusyChange?.(`Checking pull safety for ${repo.name}...`);
		setError(null);
		try {
			const fresh = await reviewRepoPullSafety(localPath, true);
			setOverrideReport(fresh);
			setConfirmMode(null);
			await onReload?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusyAction(null);
			onBusyChange?.(null);
		}
	}

	async function handleSafePull(mode: "ff" | "stash") {
		if (!localPath || busyAction) return;
		setBusyAction(mode);
		onBusyChange?.(
			mode === "ff"
				? `Fast-forwarding ${repo.name}...`
				: `Safety stashing & pulling ${repo.name}...`,
		);
		setError(null);
		try {
			const outcome =
				mode === "ff"
					? await safeFastForwardRepo(localPath)
					: await safeStashAndFastForwardRepo(localPath);
			setOverrideReport(outcome.after_report);
			setOutcomeBanner(outcome);
			setConfirmMode(null);
			await onReload?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setConfirmMode(null);
		} finally {
			setBusyAction(null);
			onBusyChange?.(null);
		}
	}

	const meta = report ? getVerdictMeta(report.verdict) : null;
	const metricsRow = report ? (
		<div className="flex flex-wrap gap-3 font-mono text-[11px] text-muted-foreground">
			<span>Target: {report.target_ref ?? "none"}</span>
			<span>Behind: {report.behind_count}</span>
			<span>Ahead: {report.ahead_count}</span>
			<span>Stashes: {report.stash_count}</span>
		</div>
	) : null;

	return (
		<div className="space-y-2.5 rounded-lg border border-border bg-card/40 p-3">
			<div className="space-y-2">
				<div className="flex items-center justify-between gap-2">
					<span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium uppercase text-muted-foreground">
						<IconShieldCheck size={14} className="shrink-0" />
						{isEveryday ? "Update Safety" : "Pull Safety"}
					</span>
					{canActLocally && (
						<button
							type="button"
							disabled={busyAction !== null}
							onClick={() => {
								void handleRecheck();
							}}
							title="Fetch origin and recompute pull safety"
							className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
						>
							<IconRefresh size={12} className={busyAction === "recheck" ? "animate-spin" : ""} />
							{isEveryday ? "Check Again" : "Fetch & Recheck"}
						</button>
					)}
				</div>
				{meta && report && (
					<div>
						<span
							className={cn(
								"inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium",
								VERDICT_BADGE_CLASSES[meta.tone],
							)}
						>
							{meta.label}
						</span>
					</div>
				)}
			</div>

			{!report ? (
				<div className="text-xs text-muted-foreground">
					{canActLocally
						? "No pull safety snapshot loaded yet. Run Fetch & Recheck to inspect incoming changes before pulling."
						: "Pull safety review will appear once this machine pushes a RepoTracker 1.10.0+ scan."}
				</div>
			) : (
				<>
					<p className="text-xs text-foreground">{report.reason}</p>
					{isEveryday ? (
						<details className="rounded border border-border/70 bg-card/50 px-2 py-1 text-[11px] text-muted-foreground">
							<summary className="cursor-pointer select-none font-medium text-muted-foreground hover:text-foreground">
								Technical git details
							</summary>
							<div className="mt-1">{metricsRow}</div>
						</details>
					) : (
						metricsRow
					)}

					<PullSafetyFileList
						title="Overlapping local files (collision risk)"
						files={report.overlapping_local_files}
						tone="destructive"
					/>
					<PullSafetyFileList
						title="Simulated merge conflicts"
						files={report.merge_tree_conflicts}
						tone="destructive"
					/>
					<PullSafetyFileList
						title="Local staged files"
						files={report.local_staged_files}
						tone="warning"
					/>
					<PullSafetyFileList
						title="Local modified files"
						files={report.local_modified_files}
						tone="warning"
					/>
					<PullSafetyFileList
						title="Local untracked files"
						files={report.local_untracked_files}
						tone="muted"
						truncated={report.local_files_truncated}
						defaultCollapsed={report.local_untracked_files.length > 4}
					/>
					<PullSafetyFileList
						title="Incoming files from remote"
						files={report.incoming_files}
						tone="muted"
						truncated={report.incoming_files_truncated}
						defaultCollapsed={report.incoming_files.length > 4}
					/>

					{report.incoming_commits.length > 0 && (
						<div className="rounded border border-border bg-card/60 px-2.5 py-2 text-xs">
							<div className="mb-1 flex items-center gap-1 font-medium text-muted-foreground">
								<IconGitPullRequest size={12} />
								Incoming commits ({report.incoming_commits.length})
							</div>
							<ul className="space-y-1">
								{report.incoming_commits.map((commit) => (
									<li key={commit.sha} className="flex items-baseline gap-2 text-[11px]">
										<span className="shrink-0 font-mono text-primary">
											{commit.sha.slice(0, 7)}
										</span>
										<span className="truncate text-foreground">
											{commit.subject ?? "(subject redacted)"}
										</span>
									</li>
								))}
							</ul>
						</div>
					)}

					<PullSafetyActions
						report={report}
						canActLocally={canActLocally}
						busyAction={busyAction}
						confirmMode={confirmMode}
						onSetConfirmMode={setConfirmMode}
						onConfirmPull={(mode) => {
							void handleSafePull(mode);
						}}
					/>

					{repo.isRemote &&
						workerConfigured &&
						machineId &&
						repo.repoKey &&
						report.verdict === "safe_fast_forward" &&
						report.safe_to_ff && (
							<RemotePullQueueAction
								machineId={machineId}
								machineName={machineName}
								repoKey={repo.repoKey}
								targetRef={report.target_ref}
								onCompleted={onReload}
							/>
						)}
				</>
			)}

			{(report !== null || needsResolutionHandoff(repo)) && (
				<PullHandoffBar
					repo={report ? { ...repo, pullSafety: report } : repo}
					machineId={machineId}
					machineName={machineName}
					machineOs={machineOs}
				/>
			)}

			{outcomeBanner && (
				<div className="space-y-1 rounded border border-success/40 bg-success/10 p-2.5 text-xs text-success">
					<div className="font-medium">
						Fast-forwarded to {outcomeBanner.target_ref} ({outcomeBanner.target_sha.slice(0, 7)}).
					</div>
					{outcomeBanner.stash_label && (
						<div className="text-[11px] text-foreground">
							Local work saved in stash{" "}
							<code className="font-mono">{outcomeBanner.stash_label}</code>. Run{" "}
							<code className="font-mono">git stash pop</code> when ready to restore it.
						</div>
					)}
				</div>
			)}

			{error && (
				<div className="flex items-start gap-2 rounded border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
					<IconAlertCircle size={14} className="mt-0.5 shrink-0" />
					<span>{error}</span>
				</div>
			)}
		</div>
	);
}
