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
import { formatCacheAge, type WorkerMachineSummary } from "@/types/worker";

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

function formatJobPolicyLabel(policy: WorkerMachineSummary["accept_jobs_from"]): string {
	if (!policy || policy === "any") return "Any machine";
	if (policy === "mcp_only") return "MCP only";
	return policy.length === 0 ? "None" : policy.join(", ");
}

function policyValue(policy: WorkerMachineSummary["accept_jobs_from"]): string {
	if (!policy || policy === "any") return "any";
	return policy === "mcp_only" ? "mcp_only" : "self";
}

function formatAuth(source?: string, count?: number): string {
	const n = typeof count === "number" ? ` (${count})` : "";
	if (source === "d1") return `D1 Token${n}`;
	if (source === "env_secret") return `Worker Secret${n}`;
	if (source === "both") return `D1 + Secret${n}`;
	return "No active token";
}

export function MachineInspector(props: MachineInspectorProps) {
	const { machine, isLocal, canEditPolicy, busy } = props;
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
					<div>
						<div className="text-[10px] text-[var(--text-3)]">Repos</div>
						<div className="font-mono text-sm font-semibold text-[var(--text)]">
							{machine.repo_count}
						</div>
					</div>
					<div>
						<div className="text-[10px] text-[var(--text-3)]">Dirty</div>
						<div className="font-mono text-sm font-semibold text-[var(--warning)]">
							{machine.dirty_count}
						</div>
					</div>
					<div>
						<div className="text-[10px] text-[var(--text-3)]">Errors</div>
						<div className="font-mono text-sm font-semibold text-[var(--danger)]">
							{machine.error_count}
						</div>
					</div>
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
						{formatAuth(machine.auth_source, machine.active_token_count)}
					</span>
				</div>
				<div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2">
					<span className="text-[var(--text-2)]">Jobs from</span>
					{canEditPolicy ? (
						<select
							aria-label={`Accept remote jobs from for ${machine.machine_id}`}
							disabled={busy}
							value={policyValue(machine.accept_jobs_from)}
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
				<button
					type="button"
					disabled={busy}
					onClick={() => props.onRescanMachine(machine.machine_id)}
					className="rt-key-primary w-full justify-center"
				>
					<IconRefresh size={14} />
					Queue Remote Rescan
				</button>
			)}

			<div className="mt-auto space-y-2 border-t border-[var(--line)] pt-2.5">
				{confirmAction ? (
					<div className="space-y-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-2.5 text-xs">
						<p className="text-[var(--danger)]">
							{confirmAction === "remove"
								? `Delete ${machine.machine_id} and its history?`
								: `Revoke D1 tokens for ${machine.machine_id}?`}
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
							View Repos <IconArrowRight size={12} />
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
