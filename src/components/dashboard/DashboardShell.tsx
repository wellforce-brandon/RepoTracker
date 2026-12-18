import { IconAlertTriangle, IconServer, IconTerminal2 } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import type { MachineReposInput } from "@/types/compare";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerAttentionItem, WorkerConfig, WorkerMachineSummary } from "@/types/worker";
import { ActivityBar } from "./ActivityBar";
import { CompareView } from "./CompareView";
import { DashboardHeader, type DashboardView } from "./DashboardHeader";
import { DashboardSidebar } from "./DashboardSidebar";
import { RadarView } from "./RadarView";
import { RepoDetailDrawer } from "./RepoDetailDrawer";
import { RepoTable } from "./RepoTable";

const EMPTY_REDACTED_REPOS: string[] = [];

interface DashboardShellProps {
	localRepos: RepoRow[];
	remoteRepos: RepoRow[];
	compareMachines: MachineReposInput[];
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	workerConfig: WorkerConfig | null;
	workerConfigured: boolean;
	workerMachines: WorkerMachineSummary[];
	remoteMachines: WorkerMachineSummary[];
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	remoteCacheFetchedAt: number | null;
	attentionItems: WorkerAttentionItem[];
	attentionLoading: boolean;
	attentionError: string | null;
	attentionCacheFetchedAt: number | null;
	onRefreshAttention: () => void;
	onToggleRedaction: (repoKey: string, redacted: boolean) => Promise<void>;
	sshHost: string;
	updater: UseUpdaterResult;
	onPullRemote: () => void;
	onRescan: () => void;
	onReload: () => Promise<void>;
	onWorkerChanged: () => Promise<void>;
}

export function DashboardShell({
	localRepos,
	remoteRepos,
	compareMachines,
	activeMachine,
	onSelectMachine,
	localSnapshot,
	localSnapshotLoading,
	workerConfig,
	workerConfigured,
	workerMachines,
	remoteMachines,
	remoteSnapshot,
	remoteLoading,
	remoteError,
	remoteCacheFetchedAt,
	attentionItems,
	attentionLoading,
	attentionError,
	attentionCacheFetchedAt,
	onRefreshAttention,
	onToggleRedaction,
	sshHost,
	updater,
	onPullRemote,
	onRescan,
	onReload,
	onWorkerChanged,
}: DashboardShellProps) {
	const [view, setView] = useState<DashboardView>("dashboard");
	const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);
	const [selectedOverrideRepo, setSelectedOverrideRepo] = useState<{
		repo: RepoRow;
		machineId?: string;
	} | null>(null);
	const [pendingRepoKey, setPendingRepoKey] = useState<string | null>(null);

	const activeRepos = activeMachine === "local" ? localRepos : remoteRepos;
	const selectedFromList = activeRepos.find((r) => r.id === selectedRepoId) ?? null;
	const drawerRepo = selectedOverrideRepo?.repo ?? selectedFromList;
	const localMachineId =
		workerConfig?.machine_id ?? localSnapshot?.machine.machine_id ?? "colt-shine";
	const drawerMachineId =
		selectedOverrideRepo?.machineId ??
		(activeMachine === "local"
			? localMachineId
			: activeMachine === "all"
				? undefined
				: activeMachine);

	const activeRemoteSummary = remoteMachines.find((m) => m.machine_id === activeMachine) ?? null;
	const canShowAllTab = workerConfigured || Boolean(remoteSnapshot);

	useEffect(() => {
		if (!pendingRepoKey) return;
		if (activeMachine !== "local" && remoteLoading) return;
		const list = activeMachine === "local" ? localRepos : remoteRepos;
		const match = list.find((r) => r.repoKey === pendingRepoKey);
		if (match) {
			setSelectedRepoId(match.id);
			setSelectedOverrideRepo(null);
			setPendingRepoKey(null);
		}
	}, [pendingRepoKey, activeMachine, remoteLoading, localRepos, remoteRepos]);

	function handleMachineSwitch(next: MachineTab) {
		setSelectedRepoId(null);
		setSelectedOverrideRepo(null);
		setPendingRepoKey(null);
		onSelectMachine(next);
	}

	function handleSelectAttentionItem(item: WorkerAttentionItem) {
		const targetTab: MachineTab = item.machine_id === localMachineId ? "local" : item.machine_id;
		setView("dashboard");
		setSelectedOverrideRepo(null);
		setSelectedRepoId(null);
		if (!item.repo_key.startsWith("machine:")) {
			setPendingRepoKey(item.repo_key);
		} else {
			setPendingRepoKey(null);
		}
		onSelectMachine(targetTab);
	}

	const localLabel =
		localSnapshot?.machine.display_name || workerConfig?.display_name || "Colt-Shine";
	const sshLabel = remoteSnapshot?.machine.display_name || sshHost || "Pendragon";

	const footerLabel =
		activeMachine === "all" ? `${compareMachines.length} machines` : `${activeRepos.length} repos`;

	const backgroundActivityLabel =
		updater.status === "downloading"
			? "Downloading update..."
			: updater.status === "checking"
				? "Checking for updates..."
				: localSnapshotLoading
					? "Refreshing local status..."
					: remoteLoading
						? "Syncing remote machine..."
						: attentionLoading
							? "Refreshing Radar..."
							: null;

	return (
		<div className="flex h-screen">
			<DashboardSidebar
				view={view}
				onChangeView={setView}
				attentionCount={attentionItems.length}
				updateAvailable={updater.status === "available"}
				footerLabel={footerLabel}
			/>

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
					canShowAllTab={canShowAllTab}
					activeRemoteSummary={activeRemoteSummary}
					remoteMachines={remoteMachines}
					remoteSnapshot={remoteSnapshot}
					remoteLoading={remoteLoading}
					remoteCacheFetchedAt={remoteCacheFetchedAt}
					attentionLoading={attentionLoading}
					onRefreshAttention={onRefreshAttention}
					onPullRemote={onPullRemote}
					onRescan={onRescan}
				/>
				<ActivityBar active={backgroundActivityLabel !== null} label={backgroundActivityLabel} />

				<div className="flex-1 overflow-hidden p-6">
					{view === "radar" ? (
						<RadarView
							items={attentionItems}
							machines={workerMachines}
							workerConfigured={workerConfigured}
							loading={attentionLoading}
							error={attentionError}
							cacheFetchedAt={attentionCacheFetchedAt}
							onSelectAttentionItem={handleSelectAttentionItem}
							onOpenSettings={() => setView("settings")}
						/>
					) : view === "dashboard" ? (
						activeMachine === "all" ? (
							<CompareView
								machines={compareMachines}
								loading={remoteLoading}
								onSelectRepo={(repo, machineId) => {
									setSelectedOverrideRepo({ repo, machineId });
									setSelectedRepoId(null);
								}}
							/>
						) : activeMachine !== "local" && remoteError && remoteCacheFetchedAt === null ? (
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
							<RepoTable
								repos={activeRepos}
								onRowClick={(repo) => {
									setSelectedOverrideRepo(null);
									setSelectedRepoId(repo.id);
								}}
							/>
						)
					) : (
						<SettingsPanel
							updater={updater}
							onReload={onReload}
							onWorkerChanged={onWorkerChanged}
						/>
					)}
				</div>
			</main>

			<RepoDetailDrawer
				repo={drawerRepo}
				machineId={drawerMachineId}
				workerConfigured={workerConfigured}
				globalRedactSubjects={workerConfig?.redact_subjects ?? false}
				redactedRepos={workerConfig?.redacted_repos ?? EMPTY_REDACTED_REPOS}
				onToggleRedaction={onToggleRedaction}
				onClose={() => {
					setSelectedRepoId(null);
					setSelectedOverrideRepo(null);
				}}
				onReload={onReload}
			/>
		</div>
	);
}
