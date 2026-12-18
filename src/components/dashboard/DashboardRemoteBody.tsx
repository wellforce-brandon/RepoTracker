import { IconAlertTriangle, IconServer, IconTerminal2 } from "@tabler/icons-react";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import type { MachineReposInput } from "@/types/compare";
import type { Snapshot } from "@/types/snapshot";
import { CompareView } from "./CompareView";
import { RepoTable } from "./RepoTable";

interface DashboardRemoteBodyProps {
	activeMachine: MachineTab;
	activeRepos: RepoRow[];
	compareMachines: MachineReposInput[];
	workerConfigured: boolean;
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	remoteCacheFetchedAt: number | null;
	sshHost: string;
	onPullRemote: () => void;
	onSelectRepo: (repo: RepoRow) => void;
	onSelectCompareRepo: (repo: RepoRow, machineId: string) => void;
}

export function DashboardRemoteBody({
	activeMachine,
	activeRepos,
	compareMachines,
	workerConfigured,
	remoteSnapshot,
	remoteLoading,
	remoteError,
	remoteCacheFetchedAt,
	sshHost,
	onPullRemote,
	onSelectRepo,
	onSelectCompareRepo,
}: DashboardRemoteBodyProps) {
	if (activeMachine === "all") {
		return (
			<CompareView
				machines={compareMachines}
				loading={remoteLoading}
				onSelectRepo={onSelectCompareRepo}
			/>
		);
	}

	if (activeMachine !== "local" && remoteError && remoteCacheFetchedAt === null) {
		return (
			<div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
				<div className="flex items-center gap-2 font-medium text-destructive">
					<IconAlertTriangle size={18} />
					Failed to load remote data for {activeMachine}
				</div>
				<pre className="whitespace-pre-wrap font-mono text-xs text-muted-foreground">
					{remoteError}
				</pre>
				<div>
					<button
						type="button"
						onClick={onPullRemote}
						className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
					>
						Retry
					</button>
				</div>
			</div>
		);
	}

	if (!workerConfigured && activeMachine === "pendragon" && !remoteSnapshot) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 text-center">
				<IconServer size={32} className="text-muted-foreground" />
				<p className="text-sm text-muted-foreground">
					{remoteLoading
						? `Running repotracker scan on ${sshHost} via SSH...`
						: `No snapshot loaded for ${sshHost} yet.`}
				</p>
				{!remoteLoading && (
					<button
						type="button"
						onClick={onPullRemote}
						className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
					>
						<IconTerminal2 size={16} />
						Pull via SSH
					</button>
				)}
			</div>
		);
	}

	return <RepoTable repos={activeRepos} onRowClick={onSelectRepo} />;
}
