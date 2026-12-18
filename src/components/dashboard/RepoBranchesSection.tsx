import { IconCheck, IconGitBranch, IconSearch, IconTrash } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { deleteMergedBranch } from "@/lib/tauri-cleanup";
import type { BranchState } from "@/types/snapshot";

interface RepoBranchesSectionProps {
	branches: BranchState[];
	localPath?: string | null;
	isRemote?: boolean;
	defaultBranch?: string;
	currentBranch?: string | null;
	onReload?: () => Promise<void> | void;
}

const DEFAULT_VISIBLE = 10;

export function RepoBranchesSection({
	branches,
	localPath,
	isRemote = false,
	defaultBranch = "main",
	currentBranch,
	onReload,
}: RepoBranchesSectionProps) {
	const [query, setQuery] = useState("");
	const [onlyActionable, setOnlyActionable] = useState(false);
	const [showAll, setShowAll] = useState(false);
	const [confirmBranch, setConfirmBranch] = useState<string | null>(null);
	const [deleting, setDeleting] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return branches.filter((b) => {
			if (
				onlyActionable &&
				b.ahead_upstream === 0 &&
				b.ahead_default === 0 &&
				!b.upstream_gone &&
				!b.merged
			) {
				return false;
			}
			if (q && !b.name.toLowerCase().includes(q)) return false;
			return true;
		});
	}, [branches, query, onlyActionable]);

	if (branches.length === 0) return null;

	const canActLocally = !isRemote && Boolean(localPath);
	const visible = showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE);
	const remaining = filtered.length - visible.length;

	async function handleDelete(branchName: string) {
		if (!localPath) return;
		setDeleting(branchName);
		setError(null);
		setNotice(null);
		try {
			const res = await deleteMergedBranch(localPath, branchName);
			setConfirmBranch(null);
			setNotice(res.message);
			await onReload?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setDeleting(null);
		}
	}

	return (
		<div>
			<div className="mb-2 flex items-center justify-between">
				<span className="flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
					<IconGitBranch size={14} />
					Branches ({branches.length})
				</span>
				<button
					type="button"
					onClick={() => setOnlyActionable((prev) => !prev)}
					className="text-[11px] text-primary hover:underline"
				>
					{onlyActionable ? "Show all" : "Actionable only"}
				</button>
			</div>

			{notice && (
				<div className="mb-2 rounded border border-success/40 bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
					{notice}
				</div>
			)}
			{error && (
				<div className="mb-2 rounded border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
					{error}
				</div>
			)}

			{branches.length > 5 && (
				<div className="relative mb-2">
					<IconSearch
						size={14}
						className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
					/>
					<input
						type="text"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Filter branches..."
						className="w-full rounded border border-border bg-card py-1 pl-8 pr-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
					/>
				</div>
			)}

			<div className="space-y-1.5">
				{visible.map((branch) => {
					const canDelete =
						canActLocally &&
						branch.merged &&
						branch.name !== defaultBranch &&
						branch.name !== currentBranch;
					const isConfirming = confirmBranch === branch.name;

					return (
						<div
							key={branch.name}
							className="flex items-center justify-between gap-2 rounded border border-border bg-card/60 px-2.5 py-1.5 text-xs"
						>
							<div className="min-w-0">
								<div className="truncate font-mono font-medium">{branch.name}</div>
								<div className="truncate font-mono text-[10px] text-muted-foreground">
									{branch.upstream ?? "no upstream"}
								</div>
							</div>
							<div className="flex shrink-0 items-center gap-1 text-[10px]">
								{branch.upstream_gone && (
									<span className="rounded bg-destructive/20 px-1.5 py-0.5 text-destructive">
										gone
									</span>
								)}
								{branch.ahead_upstream > 0 && (
									<span className="rounded bg-primary/20 px-1.5 py-0.5 text-primary">
										+{branch.ahead_upstream}
									</span>
								)}
								{branch.behind_upstream > 0 && (
									<span className="rounded bg-warning/20 px-1.5 py-0.5 text-warning">
										-{branch.behind_upstream}
									</span>
								)}
								{branch.merged && (
									<span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
										merged
									</span>
								)}
								{canDelete &&
									(isConfirming ? (
										<>
											<button
												type="button"
												disabled={deleting !== null}
												onClick={() => {
													void handleDelete(branch.name);
												}}
												className="inline-flex items-center gap-0.5 rounded bg-destructive px-1.5 py-0.5 text-white"
											>
												<IconCheck size={10} />
												{deleting === branch.name ? "..." : "Confirm"}
											</button>
											<button
												type="button"
												onClick={() => setConfirmBranch(null)}
												className="rounded border border-border px-1.5 py-0.5 text-muted-foreground"
											>
												Cancel
											</button>
										</>
									) : (
										<button
											type="button"
											disabled={deleting !== null}
											onClick={() => setConfirmBranch(branch.name)}
											title="Delete merged branch (git branch -d)"
											className="inline-flex items-center gap-0.5 rounded border border-destructive/40 px-1.5 py-0.5 text-destructive hover:bg-destructive/10"
										>
											<IconTrash size={10} />
										</button>
									))}
							</div>
						</div>
					);
				})}
			</div>

			{filtered.length > DEFAULT_VISIBLE && (
				<button
					type="button"
					onClick={() => setShowAll((prev) => !prev)}
					className="mt-2 text-xs text-primary hover:underline"
				>
					{showAll ? "Show fewer branches" : `Show ${remaining} more branches`}
				</button>
			)}
		</div>
	);
}
