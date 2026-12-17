import { IconPlus, IconX } from "@tabler/icons-react";
import { useCallback, useId, useRef, useState } from "react";
import { useNotes } from "@/hooks/useNotes";
import type { RepoRow } from "@/hooks/useRepos";
import { useTags } from "@/hooks/useTags";

interface RepoNotesTagsSectionProps {
	repo: RepoRow;
	onReload?: () => void;
}

export function RepoNotesTagsSection({ repo, onReload }: RepoNotesTagsSectionProps) {
	const { notes, setNotes, saveNotes } = useNotes(repo.isRemote ? null : repo.id);
	const { allTags, createTag, addTagToRepo, removeTagFromRepo } = useTags();
	const [tagInput, setTagInput] = useState("");
	const [showTagDropdown, setShowTagDropdown] = useState(false);
	const tagInputRef = useRef<HTMLInputElement>(null);
	const notesId = useId();
	const tagInputId = useId();

	const handleSaveNotes = useCallback(async () => {
		await saveNotes(notes);
		onReload?.();
	}, [notes, saveNotes, onReload]);

	const handleAddTag = useCallback(
		async (tagId: number) => {
			if (repo.isRemote) return;
			await addTagToRepo(repo.id, tagId);
			setTagInput("");
			setShowTagDropdown(false);
			onReload?.();
		},
		[repo.id, repo.isRemote, addTagToRepo, onReload],
	);

	const handleCreateAndAddTag = useCallback(
		async (name: string) => {
			if (repo.isRemote) return;
			const newTag = await createTag(name.trim());
			await addTagToRepo(repo.id, newTag.id);
			setTagInput("");
			setShowTagDropdown(false);
			onReload?.();
		},
		[repo.id, repo.isRemote, createTag, addTagToRepo, onReload],
	);

	const handleRemoveTag = useCallback(
		async (tagId: number) => {
			if (repo.isRemote) return;
			await removeTagFromRepo(repo.id, tagId);
			onReload?.();
		},
		[repo.id, repo.isRemote, removeTagFromRepo, onReload],
	);

	if (repo.isRemote) return null;

	return (
		<>
			<div>
				<label
					htmlFor={notesId}
					className="mb-1 block text-xs font-medium uppercase text-muted-foreground"
				>
					Notes
				</label>
				<textarea
					id={notesId}
					value={notes}
					onChange={(e) => setNotes(e.target.value)}
					onBlur={handleSaveNotes}
					placeholder="Add notes..."
					rows={3}
					className="w-full resize-none rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
				/>
			</div>

			<div>
				<label
					htmlFor={tagInputId}
					className="mb-1 block text-xs font-medium uppercase text-muted-foreground"
				>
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
						id={tagInputId}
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
							{!allTags.some((t) => t.name.toLowerCase() === tagInput.trim().toLowerCase()) && (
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
		</>
	);
}
