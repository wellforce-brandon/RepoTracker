import { IconAlertTriangle, IconCopy, IconExternalLink, IconFileText } from "@tabler/icons-react";
import { useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { computeLocalConventionHealth } from "@/types/prep";
import { RepoDrawerMetaBadges } from "./RepoDrawerMetaBadges";

interface RepoInspectorInfoTabProps {
	repo: RepoRow;
	globalRedactSubjects: boolean;
	redactedRepos: string[];
	autoFetchRepos: string[];
	onToggleRedaction?: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch?: (repoKey: string, enabled: boolean) => Promise<void>;
	onSwitchTab: (tab: "pull" | "git" | "notes") => void;
	onJumpToPlans?: () => void;
}

export function RepoInspectorInfoTab({
	repo,
	globalRedactSubjects,
	redactedRepos,
	autoFetchRepos,
	onToggleRedaction,
	onToggleAutoFetch,
	onSwitchTab,
	onJumpToPlans,
}: RepoInspectorInfoTabProps) {
	const [copied, setCopied] = useState(false);

	const wt = repo.workingTree;
	const dirtyTotal = wt ? wt.staged + wt.unstaged + wt.untracked + wt.conflicted : 0;
	const wtCount = repo.worktrees?.length ?? 0;
	const stashCount = repo.stashes?.length ?? 0;
	const branchCount = repo.branches?.length ?? 0;
	const planCount = (wt?.plan_files.length ?? 0) + (repo.plans?.length ?? 0);
	const health = repo.prepSummary
		? computeLocalConventionHealth({
				repoKey: repo.repoKey,
				remoteUrl: repo.cloneUrl,
				prepSummary: repo.prepSummary,
				plansTruncated: repo.plansTruncated,
				plans: repo.plans,
			})
		: null;

	function copyPath() {
		if (!repo.localPath) return;
		void navigator.clipboard.writeText(repo.localPath);
		setCopied(true);
		setTimeout(() => setCopied(false), 1800);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
			<button
				type="button"
				onClick={() => onSwitchTab("pull")}
				className="rt-key-primary w-full justify-center"
			>
				{repo.behindCount > 0
					? `Check Pull Safety (${repo.behindCount} behind)`
					: "Pull Safety & Handoff"}
			</button>

			<div className="rt-sunken space-y-2 p-3">
				<div className="grid grid-cols-3 gap-2">
					<div>
						<div className="text-[10px] font-medium uppercase text-[var(--text-3)]">Branch</div>
						<div className="truncate font-mono text-xs font-semibold text-[var(--text)]">
							{repo.currentBranch ?? "n/a"}
						</div>
					</div>
					<div>
						<div className="text-[10px] font-medium uppercase text-[var(--text-3)]">Dirty</div>
						<div className="font-mono text-xs font-semibold text-[var(--text)]">{dirtyTotal}</div>
					</div>
					<div>
						<div className="text-[10px] font-medium uppercase text-[var(--text-3)]">Health</div>
						<div className="font-mono text-xs font-semibold text-[var(--text)]">
							{health ? `${health.score}/100` : "n/a"}
						</div>
					</div>
				</div>
				{repo.lastCommitMessage && (
					<p className="truncate text-[11.5px] text-[var(--text-2)]" title={repo.lastCommitMessage}>
						{repo.lastCommitMessage}
					</p>
				)}
				<RepoDrawerMetaBadges
					repo={repo}
					globalRedactSubjects={globalRedactSubjects}
					redactedRepos={redactedRepos}
					autoFetchRepos={autoFetchRepos}
					onToggleRedaction={onToggleRedaction}
					onToggleAutoFetch={onToggleAutoFetch}
				/>
			</div>

			{repo.probeError && (
				<div className="flex items-start gap-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-2 text-xs text-[var(--danger)]">
					<IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
					<span className="line-clamp-2">{repo.probeError}</span>
				</div>
			)}

			{wt && (dirtyTotal > 0 || wt.plan_files.length > 0) && (
				<div className="rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3 py-2 text-xs">
					<div className="flex items-center justify-between font-semibold text-[var(--warning)]">
						<span>Working tree: {dirtyTotal} changes</span>
						{wt.plan_files.length > 0 && (
							<span className="inline-flex items-center gap-1 font-mono text-[10.5px]">
								<IconFileText size={11} />
								{wt.plan_files.length} plan
							</span>
						)}
					</div>
					<div className="mt-0.5 font-mono text-[11px] text-[var(--text-2)]">
						staged {wt.staged} · unstaged {wt.unstaged} · untracked {wt.untracked}
						{wt.conflicted > 0 ? ` · conflicted ${wt.conflicted}` : ""}
					</div>
				</div>
			)}

			{repo.localPath && (
				<div className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5">
					<code className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-2)]">
						{repo.localPath}
					</code>
					<button
						type="button"
						onClick={copyPath}
						title="Copy local path"
						className="rt-key min-h-[24px] px-1.5 text-[10px]"
					>
						<IconCopy size={12} />
						{copied ? "Copied" : "Copy"}
					</button>
				</div>
			)}

			{repo.githubUrl && (
				<a
					href={repo.githubUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex items-center gap-1.5 truncate text-xs text-[var(--accent-ink)] hover:underline"
				>
					<span className="truncate">{repo.githubUrl.replace("https://github.com/", "")}</span>
					<IconExternalLink size={12} className="shrink-0" />
				</a>
			)}

			<div className="mt-auto grid grid-cols-2 gap-2">
				<button
					type="button"
					onClick={() => onSwitchTab("pull")}
					className="rt-key min-h-[48px] flex-col items-start gap-0.5 px-3 py-2 text-left"
				>
					<span className="text-[10px] leading-snug font-medium text-[var(--text-3)]">
						Pull Safety
					</span>
					<span className="max-w-full truncate text-xs leading-snug font-semibold text-[var(--text)]">
						{repo.behindCount > 0 ? `${repo.behindCount} behind` : "Up to date"}
					</span>
				</button>
				<button
					type="button"
					onClick={() => onSwitchTab("git")}
					className="rt-key min-h-[48px] flex-col items-start gap-0.5 px-3 py-2 text-left"
				>
					<span className="text-[10px] leading-snug font-medium text-[var(--text-3)]">
						Git Objects
					</span>
					<span className="max-w-full truncate text-xs leading-snug font-semibold text-[var(--text)]">
						{wtCount} wt · {stashCount} stash
					</span>
				</button>
				<button
					type="button"
					onClick={() => onJumpToPlans?.()}
					className="rt-key min-h-[48px] flex-col items-start gap-0.5 px-3 py-2 text-left"
				>
					<span className="text-[10px] leading-snug font-medium text-[var(--text-3)]">Plans</span>
					<span className="max-w-full truncate text-xs leading-snug font-semibold text-[var(--text)]">
						{planCount} tracked
					</span>
				</button>
				<button
					type="button"
					onClick={() => onSwitchTab("notes")}
					className="rt-key min-h-[48px] flex-col items-start gap-0.5 px-3 py-2 text-left"
				>
					<span className="text-[10px] leading-snug font-medium text-[var(--text-3)]">
						History & Notes
					</span>
					<span className="max-w-full truncate text-xs leading-snug font-semibold text-[var(--text)]">
						{branchCount} br · chart
					</span>
				</button>
			</div>
		</div>
	);
}
