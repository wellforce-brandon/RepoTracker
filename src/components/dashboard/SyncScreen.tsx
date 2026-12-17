import { useEffect, useRef } from "react";
import { IconGitBranch } from "@tabler/icons-react";
import type { SyncState } from "@/hooks/useSync";
import { SyncRepoRow } from "./SyncRepoRow";

interface SyncScreenProps {
	sync: SyncState;
}

export function SyncScreen({ sync }: SyncScreenProps) {
	const activeRef = useRef<HTMLDivElement>(null);

	// Auto-scroll to the currently active repo
	useEffect(() => {
		activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
	}, [sync.repos.find((r) => r.status === "fetching" || r.status === "checking")?.path]);

	const totalCount = sync.repos.length;
	const doneCount = sync.completedCount + sync.errorCount;

	return (
		<div className="flex h-screen flex-col bg-background">
			{/* Header */}
			<div className="flex flex-col items-center gap-2 border-b px-6 pb-4 pt-8">
				<IconGitBranch size={36} className="text-primary" />
				<h1 className="text-xl font-bold">
					{sync.phase === "complete"
						? "Sync complete"
						: sync.phase === "discovering"
							? "Discovering repositories..."
							: "Syncing your repositories"}
				</h1>
				{totalCount > 0 && (
					<p className="text-sm text-muted-foreground">
						{doneCount} of {totalCount} complete
					</p>
				)}
			</div>

			{/* Repo list */}
			<div className="flex-1 overflow-y-auto py-2">
				{sync.repos.map((repo) => {
					const isActive =
						repo.status === "fetching" || repo.status === "checking";
					return (
						<SyncRepoRow
							key={repo.path}
							repo={repo}
							innerRef={isActive ? activeRef : undefined}
						/>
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
							{sync.errorCount} error{sync.errorCount === 1 ? "" : "s"} during
							sync
						</p>
					)}
					{sync.phase === "complete" && sync.errorCount === 0 && (
						<p className="text-sm text-green-400">
							All repositories synced successfully
						</p>
					)}
				</div>
			)}
		</div>
	);
}
