import { useEffect, useMemo, useState } from "react";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import type { MachineReposInput } from "@/types/compare";
import { buildPullReviewItems } from "@/types/pull-review";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerAttentionItem, WorkerConfig, WorkerMachineSummary } from "@/types/worker";
import { ActivityBar, computeBackgroundActivityLabel } from "./ActivityBar";
import { AuthRepairBanner } from "./AuthRepairBanner";
import { DashboardHeader, type DashboardView } from "./DashboardHeader";
import { DashboardRemoteBody } from "./DashboardRemoteBody";
import { DashboardSidebar } from "./DashboardSidebar";
import { MachinesView } from "./MachinesView";
import { PullReviewView } from "./PullReviewView";
import { RadarView } from "./RadarView";
import { RepoDetailDrawer } from "./RepoDetailDrawer";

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
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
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
	onLoadAllMachines,
	onFetchLocalSnapshot,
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
	const [machinesBusy, setMachinesBusy] = useState(false);
	const [pullBusyLabel, setPullBusyLabel] = useState<string | null>(null);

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
		setPendingRepoKey(item.repo_key.startsWith("machine:") ? null : item.repo_key);
		onSelectMachine(targetTab);
	}

	const localLabel =
		localSnapshot?.machine.display_name || workerConfig?.display_name || "Colt-Shine";
	const sshLabel = remoteSnapshot?.machine.display_name || sshHost || "Pendragon";
	const footerLabel =
		activeMachine === "all" ? `${compareMachines.length} machines` : `${activeRepos.length} repos`;

	const backgroundActivityLabel = computeBackgroundActivityLabel({
		updaterStatus: updater.status,
		localSnapshotLoading,
		remoteLoading,
		attentionLoading,
		machinesBusy,
		pullBusyLabel,
	});
	const drawerMachineMeta = compareMachines.find((m) => m.machineId === drawerMachineId);

	const pullReviewCount = useMemo(
		() => buildPullReviewItems(compareMachines, localMachineId).counts.total,
		[compareMachines, localMachineId],
	);

	return (
		<div className="flex h-screen">
			<DashboardSidebar
				view={view}
				onChangeView={setView}
				pullReviewCount={pullReviewCount}
				attentionCount={attentionItems.length}
				machineCount={workerMachines.length}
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
				<AuthRepairBanner
					workerConfig={workerConfig}
					remoteError={remoteError}
					attentionError={attentionError}
					onRepaired={onWorkerChanged}
				/>

				<div className="flex-1 overflow-hidden p-6">
					{view === "pull-review" ? (
						<PullReviewView
							machines={compareMachines}
							localMachineId={localMachineId}
							workerConfigured={workerConfigured}
							hasRemoteMachines={remoteMachines.length > 0}
							localSnapshotLoading={localSnapshotLoading}
							remoteLoading={remoteLoading}
							onSelectRepo={(repo, machineId) => {
								setSelectedOverrideRepo({ repo, machineId });
								setSelectedRepoId(null);
							}}
							onLoadAllMachines={onLoadAllMachines}
							onFetchRecheckAll={async () => {
								await onFetchLocalSnapshot();
								if (workerConfigured) await onLoadAllMachines();
							}}
							onReload={onReload}
							onBusyChange={setPullBusyLabel}
						/>
					) : view === "radar" ? (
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
					) : view === "machines" ? (
						<MachinesView
							machines={workerMachines}
							localMachineId={localMachineId}
							workerServerUrl={workerConfig?.server_url ?? null}
							workerConfigured={workerConfigured}
							onViewRepos={(machineId) => {
								const nextTab: MachineTab = machineId === localMachineId ? "local" : machineId;
								setView("dashboard");
								handleMachineSwitch(nextTab);
							}}
							onOpenSettings={() => setView("settings")}
							onWorkerChanged={onWorkerChanged}
							onBusyChange={setMachinesBusy}
						/>
					) : view === "dashboard" ? (
						<DashboardRemoteBody
							activeMachine={activeMachine}
							activeRepos={activeRepos}
							compareMachines={compareMachines}
							workerConfigured={workerConfigured}
							remoteSnapshot={remoteSnapshot}
							remoteLoading={remoteLoading}
							remoteError={remoteError}
							remoteCacheFetchedAt={remoteCacheFetchedAt}
							sshHost={sshHost}
							onPullRemote={onPullRemote}
							onSelectRepo={(repo) => {
								setSelectedOverrideRepo(null);
								setSelectedRepoId(repo.id);
							}}
							onSelectCompareRepo={(repo, machineId) => {
								setSelectedOverrideRepo({ repo, machineId });
								setSelectedRepoId(null);
							}}
						/>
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
				machineName={drawerMachineMeta?.displayName}
				machineOs={drawerMachineMeta?.os}
				workerConfigured={workerConfigured}
				globalRedactSubjects={workerConfig?.redact_subjects ?? false}
				redactedRepos={workerConfig?.redacted_repos ?? EMPTY_REDACTED_REPOS}
				onToggleRedaction={onToggleRedaction}
				onClose={() => {
					setSelectedRepoId(null);
					setSelectedOverrideRepo(null);
				}}
				onReload={drawerRepo?.isRemote ? onLoadAllMachines : onReload}
				onPullBusyChange={setPullBusyLabel}
			/>
		</div>
	);
}
