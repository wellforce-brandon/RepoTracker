import {
	IconDownload,
	IconExternalLink,
	IconFileText,
	IconFolder,
	IconLoader2,
	IconRefresh,
	IconX,
} from "@tabler/icons-react";
import { ActionSafetyBanner } from "@/components/ui/ActionSafetyBanner";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import { cn } from "@/lib/cn";

interface RemotePlanActionBarProps {
	remoteFetch: RemotePlanFetchState;
}

export function RemotePlanActionBar({ remoteFetch }: RemotePlanActionBarProps) {
	const {
		savedCopy,
		isSavedLocally,
		isStale,
		busy,
		busyAction,
		statusText,
		notice,
		error,
		openingApp,
		revealingFolder,
		selectedMachineId,
		selectedMachineName,
		hostOptions,
		setSelectedMachineId,
		fetchAndView,
		saveLocally,
		refreshCopy,
		openSavedInApp,
		revealInFolder,
		cancelFetch,
	} = remoteFetch;

	return (
		<div className="space-y-1.5">
			<ActionSafetyBanner
				tone="readonly"
				compact
				badgeLabel="Read-only copy"
				description={`Views or saves a local copy from ${selectedMachineName || "the other computer"} without editing files there.`}
			/>
			{hostOptions.length > 1 && (
				<div className="flex items-center justify-between gap-2 text-[11px]">
					<label htmlFor="remote-plan-host" className="shrink-0 text-[var(--text-3)]">
						Source host
					</label>
					<select
						id="remote-plan-host"
						value={selectedMachineId ?? ""}
						disabled={busy}
						onChange={(e) => setSelectedMachineId(e.target.value)}
						className="rt-input h-7 min-w-0 flex-1 px-2 text-[11px]"
					>
						{hostOptions.map((host) => (
							<option key={host.machineId} value={host.machineId}>
								{host.displayName}
								{host.agentOnline ? " (online)" : " (offline)"}
								{host.openTasks + host.doneTasks > 0
									? ` · ${host.doneTasks}/${host.openTasks + host.doneTasks}`
									: ""}
							</option>
						))}
					</select>
				</div>
			)}

			<div className="grid grid-cols-2 gap-1.5">
				<button
					type="button"
					disabled={busy || !selectedMachineId}
					onClick={() => void fetchAndView()}
					className="rt-key-primary min-h-[30px] justify-center text-xs"
				>
					{busyAction === "view" ? (
						<IconLoader2 size={13} className="animate-spin" />
					) : (
						<IconFileText size={13} />
					)}
					View Plan
				</button>

				{isSavedLocally ? (
					<button
						type="button"
						disabled={busy || openingApp}
						onClick={() => void openSavedInApp()}
						title="Open saved local copy in default Markdown app"
						className="rt-key min-h-[30px] justify-center text-xs"
					>
						{openingApp ? (
							<IconLoader2 size={13} className="animate-spin" />
						) : (
							<IconExternalLink size={13} />
						)}
						Open in App
					</button>
				) : (
					<button
						type="button"
						disabled={busy || !selectedMachineId}
						onClick={() => void saveLocally()}
						title={`Save a read-only local copy from ${selectedMachineName}`}
						className="rt-key min-h-[30px] justify-center text-xs"
					>
						{busyAction === "save" ? (
							<IconLoader2 size={13} className="animate-spin" />
						) : (
							<IconDownload size={13} />
						)}
						Save Locally
					</button>
				)}
			</div>

			{busy && statusText && (
				<div className="rt-sunken flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-[var(--text-2)]">
					<span className="flex min-w-0 items-center gap-1.5 truncate">
						<IconLoader2 size={12} className="shrink-0 animate-spin text-[var(--accent-ink)]" />
						<span className="truncate">{statusText}</span>
					</span>
					<button
						type="button"
						onClick={() => void cancelFetch()}
						className="inline-flex shrink-0 items-center gap-0.5 font-medium text-[var(--text-2)] hover:text-[var(--text)]"
					>
						<IconX size={11} />
						Cancel
					</button>
				</div>
			)}

			{!busy && isSavedLocally && savedCopy && (
				<div className="rt-sunken flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 text-[11px]">
					<div className="flex min-w-0 items-center gap-1.5">
						<span className="truncate text-[var(--text-2)]">
							Saved copy ({savedCopy.meta.machine_name})
						</span>
						{isStale && (
							<span className="shrink-0 rounded border border-[var(--warning)]/40 bg-[var(--warning)]/12 px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]">
								Newer on remote
							</span>
						)}
					</div>
					<div className="flex items-center gap-1">
						<button
							type="button"
							onClick={() => void refreshCopy()}
							title="Refresh local copy from remote"
							className="rt-key min-h-[22px] px-1.5 text-[10.5px]"
						>
							<IconRefresh size={11} />
							Refresh
						</button>
						<button
							type="button"
							disabled={revealingFolder}
							onClick={() => void revealInFolder()}
							title="Reveal saved file in folder"
							className="rt-key min-h-[22px] px-1.5 text-[10.5px]"
						>
							<IconFolder size={11} />
							Folder
						</button>
					</div>
				</div>
			)}

			{(notice || error) && (
				<div
					className={cn(
						"rounded-md border px-2 py-1 text-[11px]",
						error
							? "border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]"
							: "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]",
					)}
				>
					<span className="break-words">{error ?? notice}</span>
				</div>
			)}
		</div>
	);
}
