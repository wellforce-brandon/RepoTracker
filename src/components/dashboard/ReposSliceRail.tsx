import { IconCloudOff, IconDeviceDesktop, IconGitCompare, IconServer } from "@tabler/icons-react";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { Snapshot } from "@/types/snapshot";
import { formatCacheAge, type WorkerMachineSummary } from "@/types/worker";

export type RepoSliceFilter = "all" | "behind" | "dirty" | "pinned" | "plans";

interface ReposSliceRailProps {
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localLabel: string;
	sshLabel: string;
	localCount: number;
	remoteMachines: WorkerMachineSummary[];
	workerConfigured: boolean;
	canShowAllTab: boolean;
	compareDiffCount: number;
	sliceFilter: RepoSliceFilter;
	onChangeSliceFilter: (filter: RepoSliceFilter) => void;
	counts: Record<RepoSliceFilter, number>;
	localSnapshot: Snapshot | null;
	remoteSnapshot: Snapshot | null;
	activeRemoteSummary: WorkerMachineSummary | null;
	remoteCacheFetchedAt: number | null;
}

function formatScannedTime(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function ReposSliceRail({
	activeMachine,
	onSelectMachine,
	localLabel,
	sshLabel,
	localCount,
	remoteMachines,
	workerConfigured,
	canShowAllTab,
	compareDiffCount,
	sliceFilter,
	onChangeSliceFilter,
	counts,
	localSnapshot,
	remoteSnapshot,
	activeRemoteSummary,
	remoteCacheFetchedAt,
}: ReposSliceRailProps) {
	const { isEveryday } = useExperienceMode();
	const isCompare = activeMachine === "all";

	return (
		<div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
			<div className="space-y-1">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					{isEveryday ? "Computers" : "Machines"}
				</div>
				<button
					type="button"
					aria-current={activeMachine === "local" ? "true" : undefined}
					onClick={() => onSelectMachine("local")}
					className="rt-rail-item"
				>
					<span className="flex min-w-0 items-center gap-2">
						<IconDeviceDesktop size={14} className="shrink-0 text-[var(--success)]" />
						<span className="truncate">{localLabel}</span>
					</span>
					<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
						{localCount}
					</span>
				</button>

				{workerConfigured ? (
					remoteMachines.map((m) => (
						<button
							key={m.machine_id}
							type="button"
							aria-current={activeMachine === m.machine_id ? "true" : undefined}
							onClick={() => onSelectMachine(m.machine_id)}
							className="rt-rail-item"
						>
							<span className="flex min-w-0 items-center gap-2">
								<span
									className="h-2 w-2 shrink-0 rounded-full"
									style={{ background: m.stale ? "var(--warning)" : "var(--info)" }}
								/>
								<span className="truncate">{m.display_name}</span>
							</span>
							<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
								{m.repo_count}
							</span>
						</button>
					))
				) : sshLabel ? (
					<button
						type="button"
						aria-current={activeMachine === "ssh" ? "true" : undefined}
						onClick={() => onSelectMachine("ssh")}
						className="rt-rail-item"
					>
						<span className="flex min-w-0 items-center gap-2">
							<IconServer size={14} className="shrink-0 text-[var(--info)]" />
							<span className="truncate">{sshLabel}</span>
						</span>
						{remoteSnapshot && (
							<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
								{remoteSnapshot.repos.length}
							</span>
						)}
					</button>
				) : null}

				{canShowAllTab && (
					<button
						type="button"
						aria-current={isCompare ? "true" : undefined}
						onClick={() => onSelectMachine("all")}
						className="rt-rail-item"
					>
						<span className="flex min-w-0 items-center gap-2">
							<IconGitCompare size={14} className="shrink-0 text-[var(--warning)]" />
							<span className="truncate">{isEveryday ? "Compare Computers" : "Compare Diffs"}</span>
						</span>
						{compareDiffCount > 0 && (
							<span className="rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--warning)]">
								{compareDiffCount}
							</span>
						)}
					</button>
				)}
			</div>

			{!isCompare && (
				<div className="space-y-1 border-t border-[var(--line)] pt-2.5">
					<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
						Views
					</div>
					{(
						[
							["all", isEveryday ? "All Projects" : "Everything", false],
							["behind", isEveryday ? "Updates Ready" : "Needs Pull", true],
							["dirty", isEveryday ? "Unsaved Edits" : "Dirty Tree", true],
							["pinned", "Pinned", false],
							["plans", "Has Plans", false],
						] as const
					).map(([id, label, warn]) => (
						<button
							key={id}
							type="button"
							aria-current={sliceFilter === id ? "true" : undefined}
							onClick={() => onChangeSliceFilter(id)}
							className="rt-rail-item"
						>
							<span className="truncate">{label}</span>
							<span
								className={
									warn && counts[id] > 0
										? "rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--warning)]"
										: "rounded-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]"
								}
							>
								{counts[id]}
							</span>
						</button>
					))}
				</div>
			)}

			<div className="mt-auto space-y-1 border-t border-[var(--line)] px-1.5 pt-2.5 font-mono text-[10.5px] text-[var(--text-3)]">
				{activeMachine === "local" && localSnapshot && (
					<div className="truncate">
						Scanned {formatScannedTime(localSnapshot.scanned_at)} ({localSnapshot.duration_ms}ms)
					</div>
				)}
				{activeMachine !== "local" && !isCompare && activeRemoteSummary && (
					<div className="flex items-center justify-between gap-1">
						<span className="truncate">
							Seen {formatCacheAge(activeRemoteSummary.last_seen_at)}
						</span>
						{activeRemoteSummary.stale && (
							<span className="rounded bg-[var(--warning)]/20 px-1 py-0.5 text-[9.5px] text-[var(--warning)]">
								Stale
							</span>
						)}
					</div>
				)}
				{!workerConfigured && activeMachine === "ssh" && remoteSnapshot && (
					<div className="truncate">
						SSH {formatScannedTime(remoteSnapshot.scanned_at)} ({remoteSnapshot.duration_ms}ms)
					</div>
				)}
				{remoteCacheFetchedAt !== null && (
					<div className="inline-flex items-center gap-1 text-[var(--warning)]">
						<IconCloudOff size={11} />
						<span>Cached {formatCacheAge(remoteCacheFetchedAt)}</span>
					</div>
				)}
			</div>
		</div>
	);
}
