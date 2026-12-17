import { useEffect, useMemo, useState } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SyncScreen } from "@/components/dashboard/SyncScreen";
import { WizardShell } from "@/components/wizard/WizardShell";
import { initDatabase } from "@/db/init";
import { isSetupComplete } from "@/hooks/useConfig";
import { useMachineSnapshots } from "@/hooks/useMachineSnapshots";
import { type RepoRow, useRepos } from "@/hooks/useRepos";
import { enrichLocalRepoRow } from "@/types/snapshot";

type AppState = "loading" | "wizard" | "scanning" | "dashboard";

const EMPTY_REPOS: RepoRow[] = [];

function normalizePathKey(rawPath: string): string {
	return rawPath.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function App() {
	const [appState, setAppState] = useState<AppState>("loading");
	const { repos, runScan, loadRepos, sync } = useRepos();
	const {
		activeMachine,
		selectMachine,
		localSnapshot,
		localSnapshotLoading,
		refreshLocalSnapshot,
		workerConfigured,
		remoteOtherMachines,
		refreshWorkerMeta,
		remoteSnapshot,
		remoteRepos,
		remoteLoading,
		remoteError,
		remoteCacheFetchedAt,
		sshHost,
		pullRemote,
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
			return <WizardShell onComplete={() => setAppState("scanning")} />;
		case "scanning":
			return <SyncScreen sync={sync} />;
		case "dashboard":
			return (
				<DashboardShell
					localRepos={enrichedLocalRepos}
					remoteRepos={remoteRepos}
					activeMachine={activeMachine}
					onSelectMachine={selectMachine}
					localSnapshot={localSnapshot}
					localSnapshotLoading={localSnapshotLoading}
					workerConfigured={workerConfigured}
					remoteMachines={remoteOtherMachines}
					remoteSnapshot={remoteSnapshot}
					remoteLoading={remoteLoading}
					remoteError={remoteError}
					remoteCacheFetchedAt={remoteCacheFetchedAt}
					sshHost={sshHost}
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
