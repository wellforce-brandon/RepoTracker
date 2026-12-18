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
		<div className="flex h-screen flex-col bg-background">
			{/* Header */}
			<div className="flex flex-col items-center gap-2 border-b px-6 pb-4 pt-8">
				<IconGitBranch
					size={36}
					className={sync.phase === "complete" ? "text-green-500" : "animate-pulse text-primary"}
				/>
				<h1 className="text-xl font-bold">
					{sync.phase === "complete"
						? "Sync complete"
						: sync.phase === "discovering"
							? "Discovering repositories..."
							: "Syncing your repositories"}
				</h1>
				<div className="h-1.5 w-64 overflow-hidden rounded-full bg-muted">
					{sync.phase === "discovering" ? (
						<div className="animate-indeterminate-bar h-full w-1/3 rounded-full bg-primary" />
					) : (
						<div
							className={`h-full rounded-full transition-all duration-300 ease-out ${
								sync.phase === "complete" ? "bg-green-500" : "bg-primary"
							}`}
							style={{ width: `${progressPct}%` }}
						/>
					)}
				</div>
				{totalCount > 0 && (
					<p className="text-sm text-muted-foreground">
						{doneCount} of {totalCount} complete
						{sync.phase === "syncing" && activeCount > 0 ? ` (${activeCount} active)` : ""}
					</p>
				)}
			</div>

			{/* Repo list */}
			<div className="flex-1 overflow-y-auto py-2">
				{sync.repos.map((repo) => {
					const isActive = repo.status === "fetching" || repo.status === "checking";
					return (
						<SyncRepoRow key={repo.path} repo={repo} innerRef={isActive ? activeRef : undefined} />
					);
				})}

				{sync.phase === "discovering" && (
					<div className="flex items-center justify-center py-8 text-muted-foreground">
						Scanning directories for git repos...
					</div>
				)}
			</div>

			{/* Footer */}
			{(sync.errorCount > 0 || sync.phase === "complete") && (
				<div className="border-t px-6 py-3 text-center">
					{sync.errorCount > 0 && (
						<p className="text-sm text-red-400">
							{sync.errorCount} error{sync.errorCount === 1 ? "" : "s"} during sync
						</p>
					)}
					{sync.phase === "complete" && sync.errorCount === 0 && (
						<p className="text-sm text-green-400">All repositories synced successfully</p>
					)}
				</div>
			)}
		</div>
	);
}
