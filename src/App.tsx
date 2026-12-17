import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SyncScreen } from "@/components/dashboard/SyncScreen";
import { WizardShell } from "@/components/wizard/WizardShell";
import { initDatabase } from "@/db/init";
import { isSetupComplete } from "@/hooks/useConfig";
import { useRepos } from "@/hooks/useRepos";

type AppState = "loading" | "wizard" | "scanning" | "dashboard";

export function App() {
	const [appState, setAppState] = useState<AppState>("loading");
	const { repos, runScan, loadRepos, sync } = useRepos();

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
				.then(() => setAppState("dashboard"))
				.catch((err) => {
					console.error("[App] scan failed:", err);
					setInitError(String(err));
					setAppState("loading");
				});
		}
	}, [appState, runScan]);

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
					repos={repos}
					onRescan={() => setAppState("scanning")}
					onReload={loadRepos}
				/>
			);
	}
}
