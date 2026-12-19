import { IconGitBranch } from "@tabler/icons-react";
import { useEffect, useRef } from "react";
import type { SyncState } from "@/hooks/useSync";
import { SyncRepoRow } from "./SyncRepoRow";

interface SyncScreenProps {
	sync: SyncState;
}

export function SyncScreen({ sync }: SyncScreenProps) {
	const activeRef = useRef<HTMLDivElement>(null);

	const activePath = sync.repos.find(
		(r) => r.status === "fetching" || r.status === "checking",
	)?.path;

	// Auto-scroll to the currently active repo
	useEffect(() => {
		if (!activePath) return;
		activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
	}, [activePath]);

	const totalCount = sync.repos.length;
	const doneCount = sync.completedCount + sync.errorCount;
	const activeCount = sync.repos.filter(
		(r) => r.status === "fetching" || r.status === "checking",
	).length;
	const progressPct =
		totalCount > 0 ? Math.min(100, Math.round((doneCount / totalCount) * 100)) : 0;

	return (
		<div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
			<div className="flex shrink-0 flex-col items-center gap-2 border-b border-[var(--line)] bg-[var(--panel)] px-6 pt-8 pb-5">
				<IconGitBranch
					size={36}
					className={
						sync.phase === "complete"
							? "text-[var(--success)]"
							: "animate-pulse text-[var(--accent)]"
					}
				/>
				<h1 className="rt-display text-3xl text-[var(--text)]">
					{sync.phase === "complete"
						? "Sync complete"
						: sync.phase === "discovering"
							? "Discovering repositories..."
							: "Syncing your repositories"}
				</h1>
				<div className="rt-sunken h-2 w-64 overflow-hidden rounded-full">
					{sync.phase === "discovering" ? (
						<div className="animate-indeterminate-bar h-full w-1/3 rounded-full bg-[var(--accent)]" />
					) : (
						<div
							className={`h-full rounded-full transition-all duration-300 ease-out ${
								sync.phase === "complete" ? "bg-[var(--success)]" : "bg-[var(--accent)]"
							}`}
							style={{ width: `${progressPct}%` }}
						/>
					)}
				</div>
				{totalCount > 0 && (
					<p className="font-mono text-xs text-[var(--text-2)]">
						{doneCount} of {totalCount} complete
						{sync.phase === "syncing" && activeCount > 0 ? ` (${activeCount} active)` : ""}
					</p>
				)}
			</div>

			<div className="mx-auto my-3 flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-hidden px-4">
				<div className="rt-panel min-h-0 flex-1 overflow-y-auto py-2">
					{sync.repos.map((repo) => {
						const isActive = repo.status === "fetching" || repo.status === "checking";
						return (
							<SyncRepoRow
								key={repo.path}
								repo={repo}
								innerRef={isActive ? activeRef : undefined}
							/>
						);
					})}

					{sync.phase === "discovering" && (
						<div className="flex items-center justify-center py-8 text-sm text-[var(--text-3)]">
							Scanning directories for git repos...
						</div>
					)}
				</div>
			</div>

			{(sync.errorCount > 0 || sync.phase === "complete") && (
				<div className="shrink-0 border-t border-[var(--line)] bg-[var(--panel)] px-6 py-3 text-center">
					{sync.errorCount > 0 && (
						<p className="text-sm text-[var(--danger)]">
							{sync.errorCount} error{sync.errorCount === 1 ? "" : "s"} during sync
						</p>
					)}
					{sync.phase === "complete" && sync.errorCount === 0 && (
						<p className="text-sm text-[var(--success)]">All repositories synced successfully</p>
					)}
				</div>
			)}
		</div>
	);
}
