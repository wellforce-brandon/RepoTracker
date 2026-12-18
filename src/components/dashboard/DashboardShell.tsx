import { useEffect, useMemo, useState } from "react";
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
import { DashboardMainContent } from "./DashboardMainContent";
import { DashboardSidebar } from "./DashboardSidebar";
import { RepoDetailDrawer } from "./RepoDetailDrawer";

const EMPTY_STRING_LIST: string[] = [];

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
	attentionSnoozedCount: number;
	showSnoozedAttention: boolean;
	onToggleShowSnoozed: (next: boolean) => void;
	attentionLoading: boolean;
	attentionError: string | null;
	attentionCacheFetchedAt: number | null;
	onRefreshAttention: () => void;
	onToggleRedaction: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch: (repoKey: string, enabled: boolean) => Promise<void>;
	sshHost: string;
	updater: UseUpdaterResult;
	onPullRemote: () => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onRescan: () => void;
	onReload: () => Promise<void>;
	onWorkerChanged: () => Promise<void>;
}

export function DashboardShell(props: DashboardShellProps) {
	const [view, setView] = useState<DashboardView>("dashboard");
	const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);
	const [selectedOverrideRepo, setSelectedOverrideRepo] = useState<{
		repo: RepoRow;
		machineId?: string;
	} | null>(null);
	const [pendingRepoKey, setPendingRepoKey] = useState<string | null>(null);
	const [machinesBusy, setMachinesBusy] = useState(false);
	const [pullBusyLabel, setPullBusyLabel] = useState<string | null>(null);

	const activeRepos = props.activeMachine === "local" ? props.localRepos : props.remoteRepos;
	const selectedFromList = activeRepos.find((r) => r.id === selectedRepoId) ?? null;
	const drawerRepo = selectedOverrideRepo?.repo ?? selectedFromList;
	const localMachineId =
		props.workerConfig?.machine_id ?? props.localSnapshot?.machine.machine_id ?? "colt-shine";
	const drawerMachineId =
		selectedOverrideRepo?.machineId ??
		(props.activeMachine === "local"
			? localMachineId
			: props.activeMachine === "all"
				? undefined
				: props.activeMachine);

	const activeRemoteSummary =
		props.remoteMachines.find((m) => m.machine_id === props.activeMachine) ?? null;
	const canShowAllTab = props.workerConfigured || Boolean(props.remoteSnapshot);

	useEffect(() => {
		if (!pendingRepoKey) return;
		if (props.activeMachine !== "local" && props.remoteLoading) return;
		const list = props.activeMachine === "local" ? props.localRepos : props.remoteRepos;
		const match = list.find((r) => r.repoKey === pendingRepoKey);
		if (match) {
			setSelectedRepoId(match.id);
			setSelectedOverrideRepo(null);
			setPendingRepoKey(null);
		}
	}, [
		pendingRepoKey,
		props.activeMachine,
		props.remoteLoading,
		props.localRepos,
		props.remoteRepos,
	]);

	function handleMachineSwitch(next: MachineTab) {
		setSelectedRepoId(null);
		setSelectedOverrideRepo(null);
		setPendingRepoKey(null);
		props.onSelectMachine(next);
	}

	function jumpToRepo(machineId: string, repoKey: string) {
		const targetTab: MachineTab = machineId === localMachineId ? "local" : machineId;
		setView("dashboard");
		setSelectedOverrideRepo(null);
		setSelectedRepoId(null);
		setPendingRepoKey(repoKey.startsWith("machine:") ? null : repoKey);
		props.onSelectMachine(targetTab);
	}

	const localLabel =
		props.localSnapshot?.machine.display_name || props.workerConfig?.display_name || "Colt-Shine";
	const sshLabel = props.remoteSnapshot?.machine.display_name || props.sshHost || "Pendragon";
	const footerLabel =
		props.activeMachine === "all"
			? `${props.compareMachines.length} machines`
			: `${activeRepos.length} repos`;

	const backgroundActivityLabel = computeBackgroundActivityLabel({
		updaterStatus: props.updater.status,
		localSnapshotLoading: props.localSnapshotLoading,
		remoteLoading: props.remoteLoading,
		attentionLoading: props.attentionLoading,
		machinesBusy,
		pullBusyLabel,
	});
	const drawerMachineMeta = props.compareMachines.find((m) => m.machineId === drawerMachineId);

	const pullReviewCount = useMemo(
		() => buildPullReviewItems(props.compareMachines, localMachineId).counts.total,
		[props.compareMachines, localMachineId],
	);

	const openPlansCount = useMemo(() => {
		let count = 0;
		for (const repo of props.localRepos) {
			for (const plan of repo.plans ?? []) {
				if (!plan.is_handoff && plan.open_tasks > 0) count += 1;
			}
		}
		return count;
	}, [props.localRepos]);

	return (
		<div className="flex h-screen">
			<DashboardSidebar
				view={view}
				onChangeView={setView}
				pullReviewCount={pullReviewCount}
				openPlansCount={openPlansCount}
				attentionCount={props.attentionItems.filter((i) => !i.snoozed_until).length}
				machineCount={props.workerMachines.length}
				updateAvailable={props.updater.status === "available"}
				footerLabel={footerLabel}
			/>

			<main className="flex flex-1 flex-col overflow-hidden">
				<DashboardHeader
					view={view}
					activeMachine={props.activeMachine}
					onSelectMachine={handleMachineSwitch}
					localLabel={localLabel}
					sshLabel={sshLabel}
					localSnapshot={props.localSnapshot}
					localSnapshotLoading={props.localSnapshotLoading}
					workerConfigured={props.workerConfigured}
					canShowAllTab={canShowAllTab}
					activeRemoteSummary={activeRemoteSummary}
					remoteMachines={props.remoteMachines}
					remoteSnapshot={props.remoteSnapshot}
					remoteLoading={props.remoteLoading}
					remoteCacheFetchedAt={props.remoteCacheFetchedAt}
					attentionLoading={props.attentionLoading}
					onRefreshAttention={props.onRefreshAttention}
					onPullRemote={props.onPullRemote}
					onRescan={props.onRescan}
				/>
				<ActivityBar active={backgroundActivityLabel !== null} label={backgroundActivityLabel} />
				<AuthRepairBanner
					workerConfig={props.workerConfig}
					remoteError={props.remoteError}
					attentionError={props.attentionError}
					onRepaired={props.onWorkerChanged}
				/>

				<div className="flex-1 overflow-hidden p-6">
					<DashboardMainContent
						view={view}
						onChangeView={setView}
						activeMachine={props.activeMachine}
						activeRepos={activeRepos}
						compareMachines={props.compareMachines}
						localMachineId={localMachineId}
						localSnapshot={props.localSnapshot}
						localSnapshotLoading={props.localSnapshotLoading}
						workerConfig={props.workerConfig}
						workerConfigured={props.workerConfigured}
						workerMachines={props.workerMachines}
						remoteMachines={props.remoteMachines}
						remoteSnapshot={props.remoteSnapshot}
						remoteLoading={props.remoteLoading}
						remoteError={props.remoteError}
						remoteCacheFetchedAt={props.remoteCacheFetchedAt}
						attentionItems={props.attentionItems}
						attentionSnoozedCount={props.attentionSnoozedCount}
						showSnoozedAttention={props.showSnoozedAttention}
						onToggleShowSnoozed={props.onToggleShowSnoozed}
						onRefreshAttention={props.onRefreshAttention}
						attentionLoading={props.attentionLoading}
						attentionError={props.attentionError}
						attentionCacheFetchedAt={props.attentionCacheFetchedAt}
						sshHost={props.sshHost}
						updater={props.updater}
						onPullRemote={props.onPullRemote}
						onLoadAllMachines={props.onLoadAllMachines}
						onFetchLocalSnapshot={props.onFetchLocalSnapshot}
						onReload={props.onReload}
						onWorkerChanged={props.onWorkerChanged}
						onSelectLocalOrRemoteRepo={(repo) => {
							setSelectedOverrideRepo(null);
							setSelectedRepoId(repo.id);
						}}
						onSelectOverrideRepo={(repo, machineId) => {
							setSelectedOverrideRepo({ repo, machineId });
							setSelectedRepoId(null);
						}}
						onSelectAttentionItem={(item) => jumpToRepo(item.machine_id, item.repo_key)}
						onSelectPlanRepo={jumpToRepo}
						onSwitchMachineFromMachines={(machineId) => {
							const nextTab: MachineTab = machineId === localMachineId ? "local" : machineId;
							setView("dashboard");
							handleMachineSwitch(nextTab);
						}}
						onMachinesBusyChange={setMachinesBusy}
						onPullBusyChange={setPullBusyLabel}
					/>
				</div>
			</main>

			<RepoDetailDrawer
				repo={drawerRepo}
				machineId={drawerMachineId}
				machineName={drawerMachineMeta?.displayName}
				machineOs={drawerMachineMeta?.os}
				workerConfigured={props.workerConfigured}
				globalRedactSubjects={props.workerConfig?.redact_subjects ?? false}
				redactedRepos={props.workerConfig?.redacted_repos ?? EMPTY_STRING_LIST}
				autoFetchRepos={props.workerConfig?.auto_fetch_repos ?? EMPTY_STRING_LIST}
				onToggleRedaction={props.onToggleRedaction}
				onToggleAutoFetch={props.onToggleAutoFetch}
				onClose={() => {
					setSelectedRepoId(null);
					setSelectedOverrideRepo(null);
				}}
				onReload={drawerRepo?.isRemote ? props.onLoadAllMachines : props.onReload}
				onPullBusyChange={setPullBusyLabel}
			/>
		</div>
	);
}
