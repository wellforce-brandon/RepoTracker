import { IconDeviceDesktop, IconSettings } from "@tabler/icons-react";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { cn } from "@/lib/cn";
import { formatAgeDuration, type WorkerMachineSummary } from "@/types/worker";
import type { DashboardView } from "./WorkspaceTopbar";

export interface HomeComputersStripProps {
	localLabel: string;
	localRepoCount: number;
	localDirtyCount: number;
	workerConfigured: boolean;
	workerMachines: WorkerMachineSummary[];
	localMachineId: string;
	onChangeView: (view: DashboardView) => void;
}

export function HomeComputersStrip({
	localLabel,
	localRepoCount,
	localDirtyCount,
	workerConfigured,
	workerMachines,
	localMachineId,
	onChangeView,
}: HomeComputersStripProps) {
	const { isEveryday } = useExperienceMode();

	return (
		<section className="rt-panel p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex items-center gap-2">
					<IconDeviceDesktop size={16} className="text-[var(--accent-ink)]" />
					<h2 className="text-sm font-semibold text-[var(--text)]">
						{isEveryday ? "Connected Computers" : "Synced Machines"}
					</h2>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					{workerConfigured ? (
						<button
							type="button"
							onClick={() => onChangeView("machines")}
							className="rt-key min-h-[28px] px-2.5 text-xs"
						>
							{isEveryday ? "Manage Computers" : "Open Machines"}
						</button>
					) : (
						<button
							type="button"
							onClick={() => onChangeView("settings")}
							className="rt-key min-h-[28px] px-2.5 text-xs"
						>
							<IconSettings size={13} />
							<span>Connect another computer</span>
						</button>
					)}
				</div>
			</div>

			{workerConfigured && workerMachines.length > 0 ? (
				<div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
					{workerMachines.map((machine) => {
						const isLocal = machine.machine_id === localMachineId;
						const statusText = machine.stale
							? "Needs Update"
							: machine.agent_online
								? "Online"
								: "Idle";
						const statusCls = machine.stale
							? "border-warning/45 bg-warning/12 text-warning"
							: machine.agent_online
								? "border-success/45 bg-success/12 text-success"
								: "border-[var(--line-2)] bg-[var(--well)] text-[var(--text-2)]";
						return (
							<div
								key={machine.machine_id}
								className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--well)] px-3 py-2 text-xs"
							>
								<div className="min-w-0">
									<div className="flex items-center gap-1.5 font-medium text-[var(--text)]">
										<span className="truncate">{machine.display_name}</span>
										{isLocal && (
											<span className="shrink-0 rounded border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
												This PC
											</span>
										)}
									</div>
									<div className="mt-0.5 text-[11px] text-[var(--text-3)]">
										{machine.repo_count} {machine.repo_count === 1 ? "project" : "projects"} · seen{" "}
										{formatAgeDuration(machine.age_secs)} ago
									</div>
								</div>
								<span
									className={cn(
										"inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold",
										statusCls,
									)}
								>
									<span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
									{statusText}
								</span>
							</div>
						);
					})}
				</div>
			) : (
				<div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--well)] px-3 py-2.5 text-xs">
					<div className="flex flex-wrap items-center gap-2">
						<span className="font-semibold text-[var(--text)]">{localLabel}</span>
						<span className="rounded border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
							This PC
						</span>
						<span className="text-[var(--text-2)]">
							{localRepoCount} {localRepoCount === 1 ? "project" : "projects"} tracked
							{localDirtyCount > 0 ? ` · ${localDirtyCount} with unsaved edits` : " · all clean"}
						</span>
					</div>
					<span className="inline-flex items-center gap-1.5 rounded-full border border-success/45 bg-success/12 px-2 py-0.5 text-[10.5px] font-semibold text-success">
						<span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
						Ready
					</span>
				</div>
			)}
		</section>
	);
}
