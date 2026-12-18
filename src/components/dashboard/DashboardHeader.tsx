import {
	IconCloudOff,
	IconDeviceDesktop,
	IconGitCompare,
	IconLoader2,
	IconRefresh,
	IconServer,
	IconTerminal2,
} from "@tabler/icons-react";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import { cn } from "@/lib/cn";
import type { Snapshot } from "@/types/snapshot";
import { formatCacheAge, type WorkerMachineSummary } from "@/types/worker";

export type DashboardView =
	| "dashboard"
	| "pull-review"
	| "plans"
	| "radar"
	| "machines"
	| "settings";

interface DashboardHeaderProps {
	view: DashboardView;
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localLabel: string;
	sshLabel: string;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	workerConfigured: boolean;
	canShowAllTab: boolean;
	activeRemoteSummary: WorkerMachineSummary | null;
	remoteMachines: WorkerMachineSummary[];
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteCacheFetchedAt: number | null;
	attentionLoading: boolean;
	onRefreshAttention: () => void;
	onPullRemote: () => void;
	onRescan: () => void;
}

function formatScannedTime(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function DashboardHeader({
	view,
	activeMachine,
	onSelectMachine,
	localLabel,
	sshLabel,
	localSnapshot,
	localSnapshotLoading,
	workerConfigured,
	canShowAllTab,
	activeRemoteSummary,
	remoteMachines,
	remoteSnapshot,
	remoteLoading,
	remoteCacheFetchedAt,
	attentionLoading,
	onRefreshAttention,
	onPullRemote,
	onRescan,
}: DashboardHeaderProps) {
	const title =
		view === "dashboard"
			? "Repositories"
			: view === "pull-review"
				? "Pull Review"
				: view === "plans"
					? "Plans"
					: view === "radar"
						? "Radar"
						: view === "machines"
							? "Machines"
							: "Settings";

	return (
		<header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
			<div className="flex items-center gap-4">
				<h1 className="text-lg font-bold">{title}</h1>

				{view === "dashboard" && (
					<div className="inline-flex rounded-lg border border-border bg-card p-0.5">
						<button
							type="button"
							onClick={() => onSelectMachine("local")}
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

						{workerConfigured ? (
							remoteMachines.map((m) => (
								<button
									key={m.machine_id}
									type="button"
									onClick={() => onSelectMachine(m.machine_id)}
									className={cn(
										"inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
										activeMachine === m.machine_id
											? "bg-primary text-primary-foreground"
											: "text-muted-foreground hover:text-foreground",
									)}
								>
									<IconServer size={14} />
									{m.display_name}
									{m.stale && (
										<span
											className="rounded bg-warning/20 px-1 text-[10px] text-warning"
											title={`Last seen ${formatCacheAge(m.last_seen_at)}`}
										>
											stale
										</span>
									)}
								</button>
							))
						) : (
							<button
								type="button"
								onClick={() => onSelectMachine("pendragon")}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
									activeMachine === "pendragon"
										? "bg-primary text-primary-foreground"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								<IconServer size={14} />
								{sshLabel} (SSH)
							</button>
						)}

						{canShowAllTab && (
							<button
								type="button"
								onClick={() => onSelectMachine("all")}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
									activeMachine === "all"
										? "bg-primary text-primary-foreground"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								<IconGitCompare size={14} />
								All
							</button>
						)}
					</div>
				)}
			</div>

			{view === "radar" && workerConfigured && (
				<button
					type="button"
					onClick={onRefreshAttention}
					disabled={attentionLoading}
					className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
				>
					<IconRefresh size={16} className={attentionLoading ? "animate-spin" : ""} />
					{attentionLoading ? "Refreshing..." : "Refresh"}
				</button>
			)}

			{view === "dashboard" && (
				<div className="flex items-center gap-3">
					{activeMachine === "local" && localSnapshot && (
						<span className="text-xs text-muted-foreground">
							Scanned {formatScannedTime(localSnapshot.scanned_at)} ({localSnapshot.duration_ms}
							ms)
							{localSnapshot.error_count > 0 && (
								<span className="ml-2 text-destructive">
									{localSnapshot.error_count} error
									{localSnapshot.error_count === 1 ? "" : "s"}
								</span>
							)}
						</span>
					)}
					{activeMachine !== "local" && activeRemoteSummary && (
						<span className="text-xs text-muted-foreground">
							Reported {formatCacheAge(activeRemoteSummary.last_seen_at)}
							{activeRemoteSummary.stale && (
								<span className="ml-2 rounded bg-warning/20 px-1.5 py-0.5 text-warning">Stale</span>
							)}
						</span>
					)}
					{!workerConfigured && activeMachine === "pendragon" && remoteSnapshot && (
						<span className="text-xs text-muted-foreground">
							Scanned {formatScannedTime(remoteSnapshot.scanned_at)} ({remoteSnapshot.duration_ms}
							ms)
						</span>
					)}
					{remoteCacheFetchedAt !== null && (
						<span className="inline-flex items-center gap-1 rounded bg-warning/20 px-2 py-0.5 text-xs text-warning">
							<IconCloudOff size={12} />
							Cached {formatCacheAge(remoteCacheFetchedAt)}
						</span>
					)}
					{activeMachine === "local" && localSnapshotLoading && (
						<span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs text-primary">
							<IconLoader2 size={12} className="animate-spin" />
							Refreshing local status...
						</span>
					)}
					{activeMachine === "local" ? (
						<button
							type="button"
							onClick={onRescan}
							className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
						>
							<IconRefresh size={16} className={localSnapshotLoading ? "animate-spin" : ""} />
							Rescan
						</button>
					) : (
						<button
							type="button"
							onClick={onPullRemote}
							disabled={remoteLoading}
							className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
						>
							{workerConfigured ? (
								<IconRefresh size={16} className={remoteLoading ? "animate-spin" : ""} />
							) : (
								<IconTerminal2 size={16} className={remoteLoading ? "animate-pulse" : ""} />
							)}
							{workerConfigured
								? remoteLoading
									? "Refreshing..."
									: "Refresh"
								: remoteLoading
									? "Pulling SSH..."
									: "Pull via SSH"}
						</button>
					)}
				</div>
			)}
		</header>
	);
}
