import { useEffect, useMemo, useState } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SyncScreen } from "@/components/dashboard/SyncScreen";
import { WizardShell } from "@/components/wizard/WizardShell";
import { initDatabase } from "@/db/init";
import { isSetupComplete } from "@/hooks/useConfig";
import { useMachineSnapshots } from "@/hooks/useMachineSnapshots";
import { type RepoRow, useRepos } from "@/hooks/useRepos";
import { useUpdater } from "@/hooks/useUpdater";
import type { MachineReposInput } from "@/types/compare";
import { enrichLocalRepoRow } from "@/types/snapshot";
import { workerRepoEntryToRepoRow } from "@/types/worker";

type AppState = "loading" | "wizard" | "scanning" | "dashboard";

const EMPTY_REPOS: RepoRow[] = [];

function normalizePathKey(rawPath: string): string {
	return rawPath.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function App() {
	const [appState, setAppState] = useState<AppState>("loading");
	const updater = useUpdater();
	const { repos, runScan, loadRepos, sync } = useRepos();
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
		attentionItems,
		attentionLoading,
		attentionError,
		attentionCacheFetchedAt,
		refreshAttention,
		toggleRepoRedaction,
	} = useMachineSnapshots();

	const [initError, setInitError] = useState<string | null>(null);

	useEffect(() => {
		async function init() {
			try {
				await initDatabase();
				const done = await isSetupComplete();
				setAppState(done ? "scanning" : "wizard");
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				console.error("Init failed:", msg, err);
				setInitError(msg);
			}
		}
		init();
	}, []);

	useEffect(() => {
		if (appState === "scanning") {
			runScan()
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

	const enrichedLocalRepos = useMemo(() => {
		if (repos.length === 0) return EMPTY_REPOS;
		if (!localSnapshot) return repos;
		const byPath = new Map(localSnapshot.repos.map((r) => [normalizePathKey(r.path), r]));
		return repos.map((row) =>
			enrichLocalRepoRow(
				row,
				row.localPath ? byPath.get(normalizePathKey(row.localPath)) : undefined,
			),
		);
	}, [repos, localSnapshot]);

	const compareMachines = useMemo<MachineReposInput[]>(() => {
		const localId = workerConfig?.machine_id ?? localSnapshot?.machine.machine_id ?? "colt-shine";
		const localDisplay =
			localSnapshot?.machine.display_name || workerConfig?.display_name || "Colt-Shine";
		if (workerConfigured && workerMachines.length > 0) {
			const machines: MachineReposInput[] = [];
			let hasLocal = false;
			for (const m of workerMachines) {
				if (m.machine_id === localId) {
					hasLocal = true;
					machines.push({
						machineId: m.machine_id,
						displayName: m.display_name,
						repos: enrichedLocalRepos,
					});
				} else {
					const rows = allMachineEntries
						.filter((e) => e.machine_id === m.machine_id)
						.map((e, idx) => workerRepoEntryToRepoRow(e, idx));
					machines.push({
						machineId: m.machine_id,
						displayName: m.display_name,
						repos: rows,
					});
				}
			}
			if (!hasLocal) {
				machines.unshift({
					machineId: localId,
					displayName: localDisplay,
					repos: enrichedLocalRepos,
				});
			}
			return machines;
		}
		if (remoteSnapshot) {
			return [
				{ machineId: localId, displayName: localDisplay, repos: enrichedLocalRepos },
				{
					machineId: remoteSnapshot.machine.machine_id,
					displayName: remoteSnapshot.machine.display_name || sshHost,
					repos: remoteRepos,
				},
			];
		}
		return [{ machineId: localId, displayName: localDisplay, repos: enrichedLocalRepos }];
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

	switch (appState) {
		case "loading":
			return (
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
		case "wizard":
			return (
				<WizardShell
					onComplete={() => {
						void refreshWorkerMeta();
						setAppState("scanning");
					}}
				/>
			);
		case "scanning":
			return <SyncScreen sync={sync} />;
		case "dashboard":
			return (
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
					attentionLoading={attentionLoading}
					attentionError={attentionError}
					attentionCacheFetchedAt={attentionCacheFetchedAt}
					onRefreshAttention={() => {
						void refreshAttention();
					}}
					onToggleRedaction={toggleRepoRedaction}
					sshHost={sshHost}
					updater={updater}
					onPullRemote={() => {
						void pullRemote();
					}}
					onRescan={() => setAppState("scanning")}
					onReload={async () => {
						await loadRepos();
						await refreshLocalSnapshot();
					}}
					onWorkerChanged={refreshWorkerMeta}
				/>
			);
	}
}
