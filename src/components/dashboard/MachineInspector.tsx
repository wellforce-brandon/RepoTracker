import {
	IconArrowRight,
	IconCheck,
	IconEdit,
	IconKeyOff,
	IconRefresh,
	IconTrash,
	IconX,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { ActionSafetyBanner } from "@/components/ui/ActionSafetyBanner";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import {
	formatCacheAge,
	formatJobPolicyLabel,
	formatMachineAuthLabel,
	jobPolicySelectValue,
	type WorkerMachineSummary,
} from "@/types/worker";

interface MachineInspectorProps {
	machine: WorkerMachineSummary | null;
	isLocal: boolean;
	canEditPolicy: boolean;
	busy: boolean;
	onClose: () => void;
	onViewRepos: (machineId: string) => void;
	onRescanMachine: (machineId: string) => void;
	onRename: (machineId: string, displayName: string) => Promise<void>;
	onUpdateJobPolicy: (machineId: string, policy: "any" | "mcp_only" | string[]) => Promise<void>;
	onRevokeTokens: (machineId: string) => Promise<void>;
	onRemove: (machineId: string) => Promise<void>;
}

export function MachineInspector(props: MachineInspectorProps) {
	const { machine, isLocal, canEditPolicy, busy } = props;
	const { isEveryday } = useExperienceMode();
	const [editing, setEditing] = useState(false);
	const [draftName, setDraftName] = useState(machine?.display_name ?? "");
	const [confirmAction, setConfirmAction] = useState<"revoke" | "remove" | null>(null);

	const activeId = machine?.machine_id;
	const activeName = machine?.display_name ?? "";
	useEffect(() => {
		if (!activeId) return;
		setEditing(false);
		setConfirmAction(null);
		setDraftName(activeName);
	}, [activeId, activeName]);

	if (!machine) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-3)]">
				<p className="rt-display text-2xl text-[var(--text-2)]">Machine</p>
				<p>Select a connected machine to manage policy, rescanning, and credentials.</p>
			</div>
		);
	}

	async function handleSaveName() {
		if (!machine || !draftName.trim()) return;
		await props.onRename(machine.machine_id, draftName.trim());
		setEditing(false);
	}

	async function handleConfirm() {
		if (!machine) return;
		const act = confirmAction;
		setConfirmAction(null);
		if (act === "revoke") await props.onRevokeTokens(machine.machine_id);
		else if (act === "remove") await props.onRemove(machine.machine_id);
	}

	const agentLabel = !machine.agent_online
		? "Agent offline"
		: machine.allow_remote_actions
			? "Agent ready"
			: "Agent read-only";

	return (
		<div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
			<div className="flex shrink-0 items-center justify-between gap-2">
				<span className="font-mono text-[10.5px] uppercase text-[var(--text-3)]">
					{isLocal ? "This Machine" : "Remote Node"}
				</span>
				<button
					type="button"
					aria-label="Close inspector"
					onClick={props.onClose}
					className="rt-key min-h-[26px] px-1.5"
				>
					<IconX size={14} />
				</button>
			</div>

			<div className="shrink-0">
				{editing ? (
					<div className="flex items-center gap-1.5">
						<input
							type="text"
							aria-label="Machine display name"
							value={draftName}
							onChange={(e) => setDraftName(e.target.value)}
							className="rt-input min-h-[30px] flex-1 px-2 text-sm font-semibold"
						/>
						<button
							type="button"
							aria-label="Save name"
							disabled={busy || !draftName.trim()}
							onClick={() => void handleSaveName()}
							className="rt-key-primary min-h-[30px] px-2"
						>
							<IconCheck size={14} />
						</button>
						<button
							type="button"
							aria-label="Cancel rename"
							onClick={() => setEditing(false)}
							className="rt-key min-h-[30px] px-2"
						>
							<IconX size={14} />
						</button>
					</div>
				) : (
					<h2 className="rt-display truncate text-[28px] leading-tight text-[var(--text)]">
						{machine.display_name}
					</h2>
				)}
				<div className="font-mono text-[11px] text-[var(--text-3)]">
					{machine.machine_id} · {machine.os}
				</div>
			</div>

			<div className="rt-sunken space-y-2 p-3 text-xs">
				<div className="grid grid-cols-3 gap-2">
					{(
						[
							[isEveryday ? "Projects" : "Repos", machine.repo_count, "text-[var(--text)]"],
							[isEveryday ? "Unsaved" : "Dirty", machine.dirty_count, "text-[var(--warning)]"],
							["Errors", machine.error_count, "text-[var(--danger)]"],
						] as const
					).map(([label, value, cls]) => (
						<div key={label}>
							<div className="text-[10px] text-[var(--text-3)]">{label}</div>
							<div className={`font-mono text-sm font-semibold ${cls}`}>{value}</div>
						</div>
					))}
				</div>
				<div className="flex flex-wrap gap-1.5 border-t border-[var(--line)] pt-2 font-mono text-[10px] text-[var(--text-2)]">
					<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5">
						v{machine.app_version}
					</span>
					<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5">
						{agentLabel}
					</span>
					<span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5">
						Seen {formatCacheAge(machine.last_seen_at)}
					</span>
				</div>
			</div>

			<div className="space-y-2 text-xs">
				<div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2">
					<span className="text-[var(--text-2)]">Auth</span>
					<span className="font-mono text-[11px] text-[var(--text)]">
						{formatMachineAuthLabel(machine.auth_source, machine.active_token_count)}
					</span>
				</div>
				<div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2">
					<span className="text-[var(--text-2)]">Jobs from</span>
					{canEditPolicy ? (
						<select
							aria-label={`Accept remote jobs from for ${machine.machine_id}`}
							disabled={busy}
							value={jobPolicySelectValue(machine.accept_jobs_from)}
							onChange={(e) => {
								const v = e.target.value;
								void props.onUpdateJobPolicy(
									machine.machine_id,
									v === "mcp_only" ? "mcp_only" : v === "self" ? [machine.machine_id] : "any",
								);
							}}
							className="rt-input min-h-[26px] px-2 text-[11px]"
						>
							<option value="any">Any paired machine</option>
							<option value="mcp_only">MCP only</option>
							<option value="self">This machine only</option>
						</select>
					) : (
						<span className="font-mono text-[11px] text-[var(--text)]">
							{formatJobPolicyLabel(machine.accept_jobs_from)}
						</span>
					)}
				</div>
				<div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2">
					<span className="text-[var(--text-2)]">Git / Interval</span>
					<span className="font-mono text-[11px] text-[var(--text)]">
						{machine.git_version ?? "unknown"} · {Math.round(machine.scan_interval_secs / 60)}m
					</span>
				</div>
			</div>

			{!isLocal && (
				<div className="space-y-1.5">
					<ActionSafetyBanner
						tone="runs_remote"
						compact
						computerName={machine.display_name}
						description="Remote rescan checks folder status on that computer without editing files."
					/>
					<button
						type="button"
						disabled={busy}
						onClick={() => props.onRescanMachine(machine.machine_id)}
						className="rt-key-primary w-full justify-center"
					>
						<IconRefresh size={14} />
						{isEveryday ? "Remote Check Now" : "Queue Remote Rescan"}
					</button>
				</div>
			)}

			<div className="mt-auto space-y-2 border-t border-[var(--line)] pt-2.5">
				{confirmAction ? (
					<div className="space-y-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-2.5 text-xs">
						<p className="text-[var(--danger)]">
							{confirmAction === "remove"
								? `Remove ${machine.display_name} and its sync history?`
								: `Revoke sync tokens for ${machine.display_name}?`}
						</p>
						<div className="flex justify-end gap-1.5">
							<button
								type="button"
								onClick={() => setConfirmAction(null)}
								className="rt-key min-h-[26px] text-xs"
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={busy}
								onClick={() => void handleConfirm()}
								className="rt-key-primary min-h-[26px] text-xs"
							>
								Confirm
							</button>
						</div>
					</div>
				) : (
					<div className="grid grid-cols-2 gap-1.5">
						<button
							type="button"
							onClick={() => props.onViewRepos(machine.machine_id)}
							className="rt-key min-h-[30px] text-xs"
						>
							{isEveryday ? "View Projects" : "View Repos"} <IconArrowRight size={12} />
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => {
								setDraftName(machine.display_name);
								setEditing(true);
							}}
							className="rt-key min-h-[30px] text-xs"
						>
							<IconEdit size={12} /> Rename
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => setConfirmAction("revoke")}
							className="rt-key min-h-[30px] text-xs text-[var(--warning)]"
						>
							<IconKeyOff size={12} /> Revoke Tokens
						</button>
						<button
							type="button"
							disabled={busy || isLocal}
							onClick={() => setConfirmAction("remove")}
							className="rt-key min-h-[30px] text-xs text-[var(--danger)]"
						>
							<IconTrash size={12} /> Remove
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
