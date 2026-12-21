import { listen } from "@tauri-apps/api/event";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SyncScreen } from "@/components/dashboard/SyncScreen";
import { UpdateRestartModal } from "@/components/dashboard/UpdateRestartModal";
import { WizardShell } from "@/components/wizard/WizardShell";
import { initDatabase } from "@/db/init";
import { isSetupComplete } from "@/hooks/useConfig";
import { ExperienceModeProvider } from "@/hooks/useExperienceMode";
import { useMachineSnapshots } from "@/hooks/useMachineSnapshots";
import { type RepoRow, useRepos } from "@/hooks/useRepos";
import { useUpdater } from "@/hooks/useUpdater";
import { normalizeLocalPathKey } from "@/lib/repo-dedup";
import type { MachineReposInput } from "@/types/compare";
import { enrichLocalRepoRow } from "@/types/snapshot";
import { workerRepoEntryToRepoRow } from "@/types/worker";

type AppState = "loading" | "wizard" | "scanning" | "dashboard";

const EMPTY_REPOS: RepoRow[] = [];

export function App() {
	const [appState, setAppState] = useState<AppState>("loading");
	const updater = useUpdater();
	const { repos, runScan, loadRepos, sync, checkRecentLaunchSync } = useRepos();
	const forceRescanRef = useRef(false);
	const {
		activeMachine,
		selectMachine,
		localSnapshot,
		localSnapshotLoading,
		refreshLocalSnapshot,
		workerConfig,
		workerConfigured,
		workerMachines,
		remoteOtherMachines,
		refreshWorkerMeta,
		remoteSnapshot,
		remoteRepos,
		allMachineEntries,
		remoteLoading,
		remoteError,
		remoteCacheFetchedAt,
		sshHost,
		pullRemote,
		loadRemoteForMachine,
		attentionItems,
		attentionSnoozedCount,
		showSnoozedAttention,
		onToggleShowSnoozed,
		attentionLoading,
		attentionError,
		attentionCacheFetchedAt,
		refreshAttention,
		toggleRepoRedaction,
		toggleRepoAutoFetch,
	} = useMachineSnapshots();

	const [initError, setInitError] = useState<string | null>(null);
	const [wizardCanCancel, setWizardCanCancel] = useState(false);

	useEffect(() => {
		let cancelled = false;
		async function init() {
			try {
				await initDatabase();
				const done = await isSetupComplete();
				if (cancelled) return;
				if (!done) {
					setAppState("wizard");
					return;
				}
				const freshness = await checkRecentLaunchSync();
				if (cancelled) return;
				if (freshness.canSkipLaunchSync) {
					await loadRepos();
					if (cancelled) return;
					setAppState("dashboard");
					void refreshLocalSnapshot();
				} else {
					forceRescanRef.current = false;
					setAppState("scanning");
				}
			} catch (err) {
				if (cancelled) return;
				const msg = err instanceof Error ? err.message : String(err);
				console.error("Init failed:", msg, err);
				setInitError(msg);
			}
		}
		init();
		return () => {
			cancelled = true;
		};
	}, [checkRecentLaunchSync, loadRepos, refreshLocalSnapshot]);

	useEffect(() => {
		if (appState === "scanning") {
			const forceFetch = forceRescanRef.current;
			forceRescanRef.current = false;
			runScan({ forceFetch })
				.then(async () => {
					setAppState("dashboard");
					await refreshLocalSnapshot();
				})
				.catch((err) => {
					console.error("[App] scan failed:", err);
					setInitError(String(err));
					setAppState("loading");
				});
		}
	}, [appState, runScan, refreshLocalSnapshot]);

	useEffect(() => {
		let active = true;
		let unlisten: (() => void) | undefined;
		void listen("remote_agent:job_finished", () => {
			if (!active) return;
			void loadRepos();
			void refreshLocalSnapshot();
			void refreshWorkerMeta();
		}).then((fn) => {
			if (active) unlisten = fn;
			else fn();
		});
		return () => {
			active = false;
			unlisten?.();
		};
	}, [loadRepos, refreshLocalSnapshot, refreshWorkerMeta]);

	const enrichedLocalRepos = useMemo(() => {
		if (repos.length === 0) return EMPTY_REPOS;
		if (!localSnapshot) return repos;
		const byPath = new Map(localSnapshot.repos.map((r) => [normalizeLocalPathKey(r.path), r]));
		return repos.map((row) =>
			enrichLocalRepoRow(
				row,
				row.localPath ? byPath.get(normalizeLocalPathKey(row.localPath)) : undefined,
			),
		);
	}, [repos, localSnapshot]);

	const compareMachines = useMemo<MachineReposInput[]>(() => {
		const localId = workerConfig?.machine_id ?? localSnapshot?.machine.machine_id ?? "this-machine";
		const localDisplay =
			localSnapshot?.machine.display_name || workerConfig?.display_name || "This Machine";
		if (workerConfigured && workerMachines.length > 0) {
			const machines: MachineReposInput[] = [];
			let hasLocal = false;
			for (const m of workerMachines) {
				if (m.machine_id === localId) {
					hasLocal = true;
					machines.push({
						machineId: m.machine_id,
						displayName: m.display_name,
						os: m.os,
						repos: enrichedLocalRepos,
					});
				} else {
					const rows = allMachineEntries
						.filter((e) => e.machine_id === m.machine_id)
						.map((e, idx) => workerRepoEntryToRepoRow(e, idx));
					machines.push({
						machineId: m.machine_id,
						displayName: m.display_name,
						os: m.os,
						repos: rows,
					});
				}
			}
			if (!hasLocal) {
				machines.unshift({
					machineId: localId,
					displayName: localDisplay,
					os: localSnapshot?.machine.os,
					repos: enrichedLocalRepos,
				});
			}
			return machines;
		}
		if (remoteSnapshot) {
			return [
				{
					machineId: localId,
					displayName: localDisplay,
					os: localSnapshot?.machine.os,
					repos: enrichedLocalRepos,
				},
				{
					machineId: remoteSnapshot.machine.machine_id,
					displayName: remoteSnapshot.machine.display_name || sshHost,
					os: remoteSnapshot.machine.os,
					repos: remoteRepos,
				},
			];
		}
		return [
			{
				machineId: localId,
				displayName: localDisplay,
				os: localSnapshot?.machine.os,
				repos: enrichedLocalRepos,
			},
		];
	}, [
		workerConfig,
		workerConfigured,
		workerMachines,
		localSnapshot,
		enrichedLocalRepos,
		allMachineEntries,
		remoteSnapshot,
		remoteRepos,
		sshHost,
	]);

	let content: ReactNode;
	switch (appState) {
		case "loading":
			content = (
				<div className="flex h-screen flex-col items-center justify-center gap-4">
					<div className="text-lg text-muted-foreground">
						{initError ? "Initialization failed" : "Loading..."}
					</div>
					{initError && (
						<pre className="max-w-lg rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
							{initError}
						</pre>
					)}
				</div>
			);
			break;
		case "wizard":
			content = (
				<WizardShell
					onComplete={() => {
						setWizardCanCancel(false);
						forceRescanRef.current = true;
						void refreshWorkerMeta();
						setAppState("scanning");
					}}
					onCancel={
						wizardCanCancel
							? () => {
									setWizardCanCancel(false);
									setAppState("dashboard");
								}
							: undefined
					}
				/>
			);
			break;
		case "scanning":
			content = <SyncScreen sync={sync} />;
			break;
		case "dashboard":
			content = (
				<DashboardShell
					localRepos={enrichedLocalRepos}
					remoteRepos={remoteRepos}
					compareMachines={compareMachines}
					activeMachine={activeMachine}
					onSelectMachine={selectMachine}
					localSnapshot={localSnapshot}
					localSnapshotLoading={localSnapshotLoading}
					workerConfig={workerConfig}
					workerConfigured={workerConfigured}
					workerMachines={workerMachines}
					remoteMachines={remoteOtherMachines}
					remoteSnapshot={remoteSnapshot}
					remoteLoading={remoteLoading}
					remoteError={remoteError}
					remoteCacheFetchedAt={remoteCacheFetchedAt}
					attentionItems={attentionItems}
					attentionSnoozedCount={attentionSnoozedCount}
					showSnoozedAttention={showSnoozedAttention}
					onToggleShowSnoozed={onToggleShowSnoozed}
					attentionLoading={attentionLoading}
					attentionError={attentionError}
					attentionCacheFetchedAt={attentionCacheFetchedAt}
					onRefreshAttention={() => {
						void refreshAttention();
					}}
					onToggleRedaction={toggleRepoRedaction}
					onToggleAutoFetch={toggleRepoAutoFetch}
					sshHost={sshHost}
					updater={updater}
					onPullRemote={() => {
						void pullRemote();
					}}
					onLoadAllMachines={async () => {
						await loadRemoteForMachine("all");
					}}
					onFetchLocalSnapshot={async () => {
						await refreshLocalSnapshot({ fetch: true });
					}}
					onRescan={() => {
						forceRescanRef.current = true;
						setAppState("scanning");
					}}
					onReload={async () => {
						await loadRepos();
						await refreshLocalSnapshot();
					}}
					onWorkerChanged={refreshWorkerMeta}
					onRerunWizard={() => {
						setWizardCanCancel(true);
						setAppState("wizard");
					}}
				/>
			);
			break;
	}

	return (
		<ExperienceModeProvider>
			{content}
			<UpdateRestartModal
				open={updater.restartPromptOpen}
				pendingRestart={updater.pendingRestart}
				secondsLeft={updater.restartSecondsLeft}
				isInstalling={updater.status === "installing"}
				onRestartNow={() => {
					void updater.confirmRestartNow();
				}}
				onDelay={(delaySecs) => {
					void updater.delayRestart(delaySecs);
				}}
				onPostpone={updater.postponeRestart}
			/>
		</ExperienceModeProvider>
	);
}
