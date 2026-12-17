import {
	IconAlertTriangle,
	IconDeviceDesktop,
	IconGitBranch,
	IconRefresh,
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
import { RepoDetailDrawer } from "./RepoDetailDrawer";
import { RepoTable } from "./RepoTable";

interface DashboardShellProps {
	localRepos: RepoRow[];
	remoteRepos: RepoRow[];
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	sshHost: string;
	onPullRemote: () => void;
	onRescan: () => void;
	onReload: () => Promise<void>;
}

type View = "dashboard" | "settings";

function formatScannedTime(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function DashboardShell({
	localRepos,
	remoteRepos,
	activeMachine,
	onSelectMachine,
	localSnapshot,
	localSnapshotLoading,
	remoteSnapshot,
	remoteLoading,
	remoteError,
	sshHost,
	onPullRemote,
	onRescan,
	onReload,
}: DashboardShellProps) {
	const [view, setView] = useState<View>("dashboard");
	const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);

	const activeRepos = activeMachine === "local" ? localRepos : remoteRepos;
	const selectedRepo = activeRepos.find((r) => r.id === selectedRepoId) ?? null;
	const activeSnapshot = activeMachine === "local" ? localSnapshot : remoteSnapshot;

	function handleMachineSwitch(next: MachineTab) {
		setSelectedRepoId(null);
		onSelectMachine(next);
	}

	const localLabel = localSnapshot?.machine.display_name || "Colt-Shine";
	const remoteLabel = remoteSnapshot?.machine.display_name || sshHost || "Pendragon";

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
				<header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
					<div className="flex items-center gap-4">
						<h1 className="text-lg font-bold">
							{view === "dashboard" ? "Repositories" : "Settings"}
						</h1>

						{view === "dashboard" && (
							<div className="inline-flex rounded-lg border border-border bg-card p-0.5">
								<button
									type="button"
									onClick={() => handleMachineSwitch("local")}
									className={cn(
										"inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
										activeMachine === "local"
											? "bg-primary text-primary-foreground"
											: "text-muted-foreground hover:text-foreground",
									)}
								>
									<IconDeviceDesktop size={14} />
									{localLabel}
								</button>
								<button
									type="button"
									onClick={() => handleMachineSwitch("pendragon")}
									className={cn(
										"inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
										activeMachine === "pendragon"
											? "bg-primary text-primary-foreground"
											: "text-muted-foreground hover:text-foreground",
									)}
								>
									<IconServer size={14} />
									{remoteLabel} (SSH)
								</button>
							</div>
						)}
					</div>

					{view === "dashboard" && (
						<div className="flex items-center gap-3">
							{activeSnapshot && (
								<span className="text-xs text-muted-foreground">
									Scanned {formatScannedTime(activeSnapshot.scanned_at)} (
									{activeSnapshot.duration_ms}ms)
									{activeSnapshot.error_count > 0 && (
										<span className="ml-2 text-destructive">
											{activeSnapshot.error_count} error
											{activeSnapshot.error_count === 1 ? "" : "s"}
										</span>
									)}
								</span>
							)}
							{activeMachine === "local" && localSnapshotLoading && (
								<span className="text-xs text-muted-foreground">Probing details...</span>
							)}
							{activeMachine === "local" ? (
								<button
									type="button"
									onClick={onRescan}
									className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
								>
									<IconRefresh size={16} />
									Rescan
								</button>
							) : (
								<button
									type="button"
									onClick={onPullRemote}
									disabled={remoteLoading}
									className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
								>
									<IconTerminal2 size={16} className={remoteLoading ? "animate-pulse" : ""} />
									{remoteLoading ? "Pulling SSH..." : "Pull via SSH"}
								</button>
							)}
						</div>
					)}
				</header>

				<div className="flex-1 overflow-hidden p-6">
					{view === "dashboard" ? (
						activeMachine === "pendragon" && remoteError ? (
							<div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
								<div className="flex items-center gap-2 font-medium text-destructive">
									<IconAlertTriangle size={18} />
									Failed to pull snapshot from {sshHost}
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
										Retry SSH Pull
									</button>
								</div>
							</div>
						) : activeMachine === "pendragon" && !remoteSnapshot ? (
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
						<SettingsPanel onReload={onReload} />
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
