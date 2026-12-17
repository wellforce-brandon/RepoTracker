import { IconCopy, IconExternalLink, IconPlus, IconX } from "@tabler/icons-react";
import { useCallback, useRef, useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { useNotes } from "@/hooks/useNotes";
import { useTags } from "@/hooks/useTags";
import { StatusBadge } from "./StatusBadge";

interface RepoDetailDrawerProps {
	repo: RepoRow | null;
	onClose: () => void;
	onReload?: () => void;
}

export function RepoDetailDrawer({ repo, onClose, onReload }: RepoDetailDrawerProps) {
	const [copied, setCopied] = useState(false);
	const { notes, setNotes, saveNotes } = useNotes(repo?.id ?? null);
	const { allTags, createTag, addTagToRepo, removeTagFromRepo } = useTags();
	const [tagInput, setTagInput] = useState("");
	const [showTagDropdown, setShowTagDropdown] = useState(false);
	const tagInputRef = useRef<HTMLInputElement>(null);

	const handleSaveNotes = useCallback(async () => {
		await saveNotes(notes);
		onReload?.();
	}, [notes, saveNotes, onReload]);

	const handleAddTag = useCallback(
		async (tagId: number) => {
			if (!repo) return;
			await addTagToRepo(repo.id, tagId);
			setTagInput("");
			setShowTagDropdown(false);
			onReload?.();
		},
		[repo, addTagToRepo, onReload],
	);

	const handleCreateAndAddTag = useCallback(
		async (name: string) => {
			if (!repo) return;
			const newTag = await createTag(name.trim());
			await addTagToRepo(repo.id, newTag.id);
			setTagInput("");
			setShowTagDropdown(false);
			onReload?.();
		},
		[repo, createTag, addTagToRepo, onReload],
	);

	const handleRemoveTag = useCallback(
		async (tagId: number) => {
			if (!repo) return;
			await removeTagFromRepo(repo.id, tagId);
			onReload?.();
		},
		[repo, removeTagFromRepo, onReload],
	);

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

					{/* Notes */}
					<div>
						<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
							Notes
						</label>
						<textarea
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							onBlur={handleSaveNotes}
							placeholder="Add notes..."
							rows={3}
							className="w-full resize-none rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
						/>
					</div>

					{/* Categories */}
					<div>
						<label className="mb-1 block text-xs font-medium uppercase text-muted-foreground">
							Categories
						</label>
						<div className="flex flex-wrap gap-1.5">
							{repo.tags.map((t) => (
								<span
									key={t.id}
									className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
									style={{ backgroundColor: `${t.color}20`, color: t.color }}
								>
									{t.name}
									<button
										type="button"
										onClick={() => handleRemoveTag(t.id)}
										className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-black/10"
									>
										<IconX size={10} />
									</button>
								</span>
							))}
						</div>
						<div className="relative mt-2">
							<input
								ref={tagInputRef}
								type="text"
								value={tagInput}
								onChange={(e) => {
									setTagInput(e.target.value);
									setShowTagDropdown(true);
								}}
								onFocus={() => setShowTagDropdown(true)}
								onBlur={() => setTimeout(() => setShowTagDropdown(false), 150)}
								placeholder="Add category..."
								className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
							/>
							{showTagDropdown && tagInput.trim() && (
								<div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-40 overflow-auto rounded-lg border border-border bg-card shadow-lg">
									{allTags
										.filter(
											(t) =>
												t.name.toLowerCase().includes(tagInput.toLowerCase()) &&
												!repo.tags.some((rt) => rt.id === t.id),
										)
										.map((t) => (
											<button
												key={t.id}
												type="button"
												onMouseDown={() => handleAddTag(t.id)}
												className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
											>
												<span
													className="h-2.5 w-2.5 rounded-full"
													style={{ backgroundColor: t.color }}
												/>
												{t.name}
											</button>
										))}
									{!allTags.some(
										(t) => t.name.toLowerCase() === tagInput.trim().toLowerCase(),
									) && (
										<button
											type="button"
											onMouseDown={() => handleCreateAndAddTag(tagInput)}
											className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary transition-colors hover:bg-muted"
										>
											<IconPlus size={14} />
											Create "{tagInput.trim()}"
										</button>
									)}
								</div>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
