import {
	IconAlertTriangle,
	IconCopy,
	IconExternalLink,
	IconEye,
	IconEyeOff,
	IconFileText,
	IconX,
} from "@tabler/icons-react";
import { useState } from "react";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { PinRepoButton } from "./PinRepoButton";
import { PullSafetyPanel } from "./PullSafetyPanel";
import { RepoBranchesSection } from "./RepoBranchesSection";
import { RepoHistoryChart } from "./RepoHistoryChart";
import { RepoNotesTagsSection } from "./RepoNotesTagsSection";
import { RepoStashesSection } from "./RepoStashesSection";
import { RepoWorktreesSection } from "./RepoWorktreesSection";
import { StatusBadge } from "./StatusBadge";

const EMPTY_REDACTED_REPOS: string[] = [];

interface RepoDetailDrawerProps {
	repo: RepoRow | null;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	workerConfigured?: boolean;
	globalRedactSubjects?: boolean;
	redactedRepos?: string[];
	onToggleRedaction?: (repoKey: string, redacted: boolean) => Promise<void>;
	onClose: () => void;
	onReload?: () => Promise<void> | void;
	onPullBusyChange?: (label: string | null) => void;
}

export function RepoDetailDrawer({
	repo,
	machineId,
	machineName,
	machineOs,
	workerConfigured = false,
	globalRedactSubjects = false,
	redactedRepos = EMPTY_REDACTED_REPOS,
	onToggleRedaction,
	onClose,
	onReload,
	onPullBusyChange,
}: RepoDetailDrawerProps) {
	const [copied, setCopied] = useState(false);
	const [redactionBusy, setRedactionBusy] = useState(false);
	const { isRepoPinned, toggleRepoPin } = usePinnedRepos();

	if (!repo) return null;

	function copyPath() {
		if (repo?.localPath) {
			navigator.clipboard.writeText(repo.localPath);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		}
	}

	const wt = repo.workingTree;
	const dirtyTotal = wt ? wt.staged + wt.unstaged + wt.untracked + wt.conflicted : 0;
	const repoKey = repo.repoKey;
	const isPerRepoRedacted = Boolean(
		repoKey &&
			redactedRepos.some(
				(entry) =>
					entry.toLowerCase() === repoKey.toLowerCase() ||
					entry.toLowerCase() === repo.name.toLowerCase(),
			),
	);
	const isRedacted = globalRedactSubjects || isPerRepoRedacted;

	async function handleRedactionClick() {
		if (!repoKey || !onToggleRedaction || globalRedactSubjects || redactionBusy) return;
		setRedactionBusy(true);
		try {
			await onToggleRedaction(repoKey, !isPerRepoRedacted);
		} finally {
			setRedactionBusy(false);
		}
	}

	return (
		<div className="fixed inset-y-0 right-0 z-50 flex">
			<button
				type="button"
				aria-label="Close drawer"
				className="fixed inset-0 bg-black/50"
				onClick={onClose}
			/>

			<div className="relative ml-auto flex h-full w-[440px] max-w-full flex-col border-l border-border bg-background p-6">
				<div className="mb-5 flex items-start justify-between gap-2">
					<div className="min-w-0">
						<h2 className="truncate text-xl font-bold">{repo.name}</h2>
						{repo.repoKey && (
							<div className="truncate font-mono text-xs text-muted-foreground">{repo.repoKey}</div>
						)}
					</div>
					<div className="flex shrink-0 items-center gap-1">
						<PinRepoButton
							pinned={isRepoPinned(repo)}
							repoName={repo.name}
							size={18}
							onToggle={() => toggleRepoPin(repo)}
						/>
						<button
							type="button"
							onClick={onClose}
							aria-label="Close"
							className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
						>
							<IconX size={20} />
						</button>
					</div>
				</div>

				<div className="flex-1 space-y-4 overflow-auto pr-1">
					{repo.probeError && (
						<div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
							<IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
							<span>{repo.probeError}</span>
						</div>
					)}

					<div className="flex flex-wrap items-center gap-2">
						<StatusBadge
							status={repo.syncStatus}
							aheadCount={repo.aheadCount}
							behindCount={repo.behindCount}
						/>
						{repo.defaultBehindOrigin !== null &&
							repo.defaultBehindOrigin !== undefined &&
							repo.defaultBehindOrigin > 0 && (
								<span className="rounded-full bg-warning/20 px-2 py-0.5 text-xs text-warning">
									{repo.defaultBranch} {repo.defaultBehindOrigin} behind origin
								</span>
							)}
						{repoKey && onToggleRedaction && (
							<button
								type="button"
								disabled={globalRedactSubjects || redactionBusy}
								onClick={() => {
									void handleRedactionClick();
								}}
								title={
									globalRedactSubjects
										? "Global subject redaction is enabled in Settings"
										: "Toggle commit and stash subject redaction for this repository"
								}
								className={cn(
									"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
									isRedacted
										? "border-primary/40 bg-primary/15 text-primary"
										: "border-border text-muted-foreground hover:text-foreground",
								)}
							>
								{isRedacted ? <IconEyeOff size={12} /> : <IconEye size={12} />}
								{isRedacted ? "Subjects redacted" : "Redact subjects"}
							</button>
						)}
					</div>

					{repo.localPath && (
						<div>
							<div className="mb-1 text-xs font-medium uppercase text-muted-foreground">Path</div>
							<div className="flex items-center gap-2">
								<code className="flex-1 truncate rounded bg-muted px-2 py-1 font-mono text-xs">
									{repo.localPath}
								</code>
								<button
									type="button"
									onClick={copyPath}
									className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
									title="Copy path"
								>
									<IconCopy size={14} />
								</button>
								{copied && <span className="text-xs text-success">Copied!</span>}
							</div>
						</div>
					)}

					{repo.githubUrl && (
						<div>
							<div className="mb-1 text-xs font-medium uppercase text-muted-foreground">GitHub</div>
							<a
								href={repo.githubUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
							>
								{repo.githubUrl.replace("https://github.com/", "")}
								<IconExternalLink size={14} />
							</a>
						</div>
					)}

					<div className="grid grid-cols-2 gap-4">
						<div>
							<div className="mb-1 text-xs font-medium uppercase text-muted-foreground">
								Default Branch
							</div>
							<span className="font-mono text-sm">{repo.defaultBranch}</span>
						</div>
						{repo.currentBranch && (
							<div>
								<div className="mb-1 text-xs font-medium uppercase text-muted-foreground">
									Current Branch
								</div>
								<span className="font-mono text-sm">{repo.currentBranch}</span>
							</div>
						)}
					</div>

					{wt && (dirtyTotal > 0 || wt.plan_files.length > 0) && (
						<div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs">
							<div className="font-medium text-warning">
								Working Tree ({dirtyTotal} change{dirtyTotal === 1 ? "" : "s"})
							</div>
							<div className="mt-1 flex flex-wrap gap-3 text-muted-foreground">
								<span>staged: {wt.staged}</span>
								<span>unstaged: {wt.unstaged}</span>
								<span>untracked: {wt.untracked}</span>
								{wt.conflicted > 0 && (
									<span className="text-destructive">conflicted: {wt.conflicted}</span>
								)}
							</div>
							{wt.plan_files.length > 0 && (
								<div className="mt-2 border-t border-warning/20 pt-2">
									<div className="mb-1 flex items-center gap-1 font-medium text-foreground">
										<IconFileText size={12} />
										Loose plan files ({wt.plan_files.length})
									</div>
									<ul className="space-y-0.5 font-mono text-[11px] text-muted-foreground">
										{wt.plan_files.map((pf) => (
											<li key={pf} className="truncate">
												{pf}
											</li>
										))}
									</ul>
								</div>
							)}
						</div>
					)}

					{repo.lastCommitMessage && (
						<div>
							<div className="mb-1 text-xs font-medium uppercase text-muted-foreground">
								Last Commit
							</div>
							<p className="text-sm">{repo.lastCommitMessage}</p>
							{repo.lastCommitDate && (
								<p className="mt-0.5 text-xs text-muted-foreground">
									{new Date(repo.lastCommitDate).toLocaleString()}
								</p>
							)}
						</div>
					)}

					<PullSafetyPanel
						key={repo.localPath ?? repo.repoKey ?? String(repo.id)}
						repo={repo}
						machineId={machineId}
						machineName={machineName}
						machineOs={machineOs}
						workerConfigured={workerConfigured}
						onReload={onReload}
						onBusyChange={onPullBusyChange}
					/>

					{repo.worktrees && repo.worktrees.length > 0 && (
						<RepoWorktreesSection worktrees={repo.worktrees} />
					)}

					{repo.stashes && repo.stashes.length > 0 && <RepoStashesSection stashes={repo.stashes} />}

					{repo.branches && repo.branches.length > 0 && (
						<RepoBranchesSection branches={repo.branches} />
					)}

					{workerConfigured && repoKey && (
						<RepoHistoryChart repoKey={repoKey} machineId={machineId} />
					)}

					<RepoNotesTagsSection repo={repo} onReload={onReload} />
				</div>
			</div>
		</div>
	);
}
