import { IconCopy, IconExternalLink, IconX } from "@tabler/icons-react";
import { useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { StatusBadge } from "./StatusBadge";

interface RepoDetailDrawerProps {
	repo: RepoRow | null;
	onClose: () => void;
}

export function RepoDetailDrawer({ repo, onClose }: RepoDetailDrawerProps) {
	const [copied, setCopied] = useState(false);

	if (!repo) return null;

	function copyPath() {
		if (repo?.localPath) {
			navigator.clipboard.writeText(repo.localPath);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		}
	}

	return (
		<div className="fixed inset-y-0 right-0 z-50 flex">
			{/* Backdrop */}
			<div className="fixed inset-0 bg-black/50" onClick={onClose} />

			{/* Drawer */}
			<div className="relative ml-auto flex h-full w-96 flex-col border-l border-border bg-background p-6">
				<div className="mb-6 flex items-start justify-between">
					<h2 className="text-xl font-bold">{repo.name}</h2>
					<button
						type="button"
						onClick={onClose}
						className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
					>
						<IconX size={20} />
					</button>
				</div>

				<div className="flex-1 space-y-4 overflow-auto">
					{/* Status */}
					<div>
						<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
							Status
						</label>
						<StatusBadge
							status={repo.syncStatus}
							aheadCount={repo.aheadCount}
							behindCount={repo.behindCount}
						/>
					</div>

					{/* Local path */}
					{repo.localPath && (
						<div>
							<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
								Local Path
							</label>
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

					{/* GitHub URL */}
					{repo.githubUrl && (
						<div>
							<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
								GitHub
							</label>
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

					{/* Description */}
					{repo.description && (
						<div>
							<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
								Description
							</label>
							<p className="text-sm text-muted-foreground">{repo.description}</p>
						</div>
					)}

					{/* Branches */}
					<div className="grid grid-cols-2 gap-4">
						<div>
							<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
								Default Branch
							</label>
							<span className="font-mono text-sm">{repo.defaultBranch}</span>
						</div>
						{repo.currentBranch && (
							<div>
								<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
									Current Branch
								</label>
								<span className="font-mono text-sm">{repo.currentBranch}</span>
							</div>
						)}
					</div>

					{/* Ahead/Behind */}
					{(repo.aheadCount > 0 || repo.behindCount > 0) && (
						<div className="grid grid-cols-2 gap-4">
							<div>
								<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
									Ahead
								</label>
								<span className="text-sm">{repo.aheadCount} commit{repo.aheadCount === 1 ? "" : "s"}</span>
							</div>
							<div>
								<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
									Behind
								</label>
								<span className="text-sm">{repo.behindCount} commit{repo.behindCount === 1 ? "" : "s"}</span>
							</div>
						</div>
					)}

					{/* Last commit */}
					{repo.lastCommitMessage && (
						<div>
							<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
								Last Commit
							</label>
							<p className="text-sm">{repo.lastCommitMessage}</p>
							{repo.lastCommitDate && (
								<p className="mt-0.5 text-xs text-muted-foreground">
									{new Date(repo.lastCommitDate).toLocaleString()}
								</p>
							)}
						</div>
					)}

					{/* Language */}
					{repo.primaryLanguage && (
						<div>
							<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
								Language
							</label>
							<span className="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
								{repo.primaryLanguage}
							</span>
						</div>
					)}

					{/* Dirty indicator */}
					{repo.hasUncommitted && (
						<div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2">
							<span className="text-sm text-warning">Has uncommitted changes</span>
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
