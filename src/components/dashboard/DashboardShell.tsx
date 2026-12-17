import {
	IconAlertTriangle,
	IconGitBranch,
	IconServer,
	IconSettings,
	IconTerminal2,
} from "@tabler/icons-react";
import { useState } from "react";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerMachineSummary } from "@/types/worker";
import { DashboardHeader, type DashboardView } from "./DashboardHeader";
import { RepoDetailDrawer } from "./RepoDetailDrawer";
import { RepoTable } from "./RepoTable";

interface DashboardShellProps {
	localRepos: RepoRow[];
	remoteRepos: RepoRow[];
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	workerConfigured: boolean;
	remoteMachines: WorkerMachineSummary[];
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	remoteCacheFetchedAt: number | null;
	sshHost: string;
	onPullRemote: () => void;
	onRescan: () => void;
	onReload: () => Promise<void>;
	onWorkerChanged: () => Promise<void>;
}

export function DashboardShell({
	localRepos,
	remoteRepos,
	activeMachine,
	onSelectMachine,
	localSnapshot,
	localSnapshotLoading,
	workerConfigured,
	remoteMachines,
	remoteSnapshot,
	remoteLoading,
	remoteError,
	remoteCacheFetchedAt,
	sshHost,
	onPullRemote,
	onRescan,
	onReload,
	onWorkerChanged,
}: DashboardShellProps) {
	const [view, setView] = useState<DashboardView>("dashboard");
	const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);

	const activeRepos = activeMachine === "local" ? localRepos : remoteRepos;
	const selectedRepo = activeRepos.find((r) => r.id === selectedRepoId) ?? null;
	const activeRemoteSummary = remoteMachines.find((m) => m.machine_id === activeMachine) ?? null;

	function handleMachineSwitch(next: MachineTab) {
		setSelectedRepoId(null);
		onSelectMachine(next);
	}

	const localLabel = localSnapshot?.machine.display_name || "Colt-Shine";
	const sshLabel = remoteSnapshot?.machine.display_name || sshHost || "Pendragon";

	return (
		<div className="flex h-screen">
			<aside className="flex w-48 flex-col border-r border-border bg-card">
				<div className="flex items-center gap-2 border-b border-border px-4 py-4">
					<IconGitBranch size={20} className="text-primary" />
					<span className="font-bold">RepoTracker</span>
				</div>

				<nav className="flex-1 p-2">
					<button
						type="button"
						onClick={() => setView("dashboard")}
						className={cn(
							"flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
							view === "dashboard"
								? "bg-primary/10 font-medium text-primary"
								: "text-muted-foreground hover:bg-muted hover:text-foreground",
						)}
					>
						<IconGitBranch size={16} />
						Dashboard
					</button>
					<button
						type="button"
						onClick={() => setView("settings")}
						className={cn(
							"flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
							view === "settings"
								? "bg-primary/10 font-medium text-primary"
								: "text-muted-foreground hover:bg-muted hover:text-foreground",
						)}
					>
						<IconSettings size={16} />
						Settings
					</button>
				</nav>

				<div className="border-t border-border p-2 text-center text-xs text-muted-foreground">
					{activeRepos.length} repos
				</div>
			</aside>

			<main className="flex flex-1 flex-col overflow-hidden">
				<DashboardHeader
					view={view}
					activeMachine={activeMachine}
					onSelectMachine={handleMachineSwitch}
					localLabel={localLabel}
					sshLabel={sshLabel}
					localSnapshot={localSnapshot}
					localSnapshotLoading={localSnapshotLoading}
					workerConfigured={workerConfigured}
					activeRemoteSummary={activeRemoteSummary}
					remoteMachines={remoteMachines}
					remoteSnapshot={remoteSnapshot}
					remoteLoading={remoteLoading}
					remoteCacheFetchedAt={remoteCacheFetchedAt}
					onPullRemote={onPullRemote}
					onRescan={onRescan}
				/>

				<div className="flex-1 overflow-hidden p-6">
					{view === "dashboard" ? (
						activeMachine !== "local" && remoteError && remoteCacheFetchedAt === null ? (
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
						) : !workerConfigured && activeMachine === "pendragon" && !remoteSnapshot ? (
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
						) : (
							<RepoTable repos={activeRepos} onRowClick={(repo) => setSelectedRepoId(repo.id)} />
						)
					) : (
						<SettingsPanel onReload={onReload} onWorkerChanged={onWorkerChanged} />
					)}
				</div>
			</main>

			<RepoDetailDrawer
				repo={selectedRepo}
				onClose={() => setSelectedRepoId(null)}
				onReload={onReload}
			/>
		</div>
	);
}
