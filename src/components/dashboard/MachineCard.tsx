import {
	IconArrowRight,
	IconCheck,
	IconEdit,
	IconKeyOff,
	IconRefresh,
	IconServer,
	IconTrash,
	IconX,
} from "@tabler/icons-react";
import { useState } from "react";
import { formatCacheAge, type WorkerMachineSummary } from "@/types/worker";

interface MachineCardProps {
	machine: WorkerMachineSummary;
	isLocal: boolean;
	canEditPolicy: boolean;
	busy: boolean;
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

function policyToSelectValue(policy: WorkerMachineSummary["accept_jobs_from"]): string {
	if (!policy || policy === "any") return "any";
	if (policy === "mcp_only") return "mcp_only";
	return "self";
}

function formatAuthBadge(source: string | undefined, count: number | undefined): string {
	const countSuffix = typeof count === "number" ? ` (${count})` : "";
	switch (source) {
		case "d1":
			return `D1 Token${countSuffix}`;
		case "env_secret":
			return `Worker Secret${countSuffix}`;
		case "both":
			return `D1 + Secret${countSuffix}`;
		default:
			return "No active token";
	}
}

export function MachineCard({
	machine,
	isLocal,
	canEditPolicy,
	busy,
	onViewRepos,
	onRescanMachine,
	onRename,
	onUpdateJobPolicy,
	onRevokeTokens,
	onRemove,
}: MachineCardProps) {
	const agentBadge = !machine.agent_online
		? { label: "Agent offline", cls: "bg-muted text-muted-foreground" }
		: machine.allow_remote_actions
			? { label: "Agent ready", cls: "bg-success/15 text-success" }
			: { label: "Agent read-only", cls: "bg-muted text-muted-foreground" };
	const [editing, setEditing] = useState(false);
	const [draftName, setDraftName] = useState(machine.display_name);
	const [confirmAction, setConfirmAction] = useState<"revoke" | "remove" | null>(null);

	async function handleSaveName() {
		const trimmed = draftName.trim();
		if (!trimmed) return;
		await onRename(machine.machine_id, trimmed);
		setEditing(false);
	}

	async function handleConfirm() {
		const action = confirmAction;
		setConfirmAction(null);
		if (action === "revoke") {
			await onRevokeTokens(machine.machine_id);
		} else if (action === "remove") {
			await onRemove(machine.machine_id);
		}
	}

	return (
		<div className="rounded-lg border border-border bg-card p-4">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						<IconServer size={16} className="shrink-0 text-primary" />
						{editing ? (
							<div className="flex items-center gap-1.5">
								<input
									type="text"
									value={draftName}
									onChange={(e) => setDraftName(e.target.value)}
									className="rounded border border-primary bg-background px-2 py-0.5 text-sm font-semibold focus:outline-none"
									aria-label="Machine display name"
								/>
								<button
									type="button"
									onClick={() => void handleSaveName()}
									disabled={busy || !draftName.trim()}
									className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
									aria-label="Save machine name"
								>
									<IconCheck size={13} />
								</button>
								<button
									type="button"
									onClick={() => {
										setEditing(false);
										setDraftName(machine.display_name);
									}}
									className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
									aria-label="Cancel rename"
								>
									<IconX size={13} />
								</button>
							</div>
						) : (
							<h3 className="text-sm font-semibold">{machine.display_name}</h3>
						)}
						<code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
							{machine.machine_id}
						</code>
						{isLocal && (
							<span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
								This Machine
							</span>
						)}
					</div>

					<div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
						<span>OS: {machine.os}</span>
						<span>App: v{machine.app_version}</span>
						<span>Git: {machine.git_version ?? "unknown"}</span>
						<span>Interval: {Math.round(machine.scan_interval_secs / 60)}m</span>
						<span>Auth: {formatAuthBadge(machine.auth_source, machine.active_token_count)}</span>
						<span className="inline-flex items-center gap-1">
							Jobs from:
							{canEditPolicy ? (
								<select
									aria-label={`Accept remote jobs from for ${machine.machine_id}`}
									disabled={busy}
									value={policyToSelectValue(machine.accept_jobs_from)}
									onChange={(e) => {
										const v = e.target.value;
										const next: "any" | "mcp_only" | string[] =
											v === "mcp_only" ? "mcp_only" : v === "self" ? [machine.machine_id] : "any";
										void onUpdateJobPolicy(machine.machine_id, next);
									}}
									className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary"
								>
									<option value="any">Any paired machine</option>
									<option value="mcp_only">MCP only</option>
									<option value="self">This machine only</option>
								</select>
							) : (
								<span>{formatJobPolicyLabel(machine.accept_jobs_from)}</span>
							)}
						</span>
						{machine.revoked_at ? (
							<span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-medium text-destructive">
								Revoked
							</span>
						) : null}
					</div>
				</div>

				<div className="flex flex-col items-end gap-1 text-xs">
					<div className="flex items-center gap-1.5">
						<span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${agentBadge.cls}`}>
							{agentBadge.label}
						</span>
						<span
							className={
								machine.stale
									? "rounded-full bg-warning/20 px-2 py-0.5 font-medium text-warning"
									: "rounded-full bg-success/15 px-2 py-0.5 font-medium text-success"
							}
						>
							{machine.stale ? "Stale" : "Online"}
						</span>
					</div>
					<span className="text-muted-foreground">Seen {formatCacheAge(machine.last_seen_at)}</span>
				</div>
			</div>

			<div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
				<div className="flex flex-wrap items-center gap-4 text-xs">
					<span>
						<strong className="font-mono">{machine.repo_count}</strong> repos
					</span>
					<span className={machine.dirty_count > 0 ? "text-warning" : "text-muted-foreground"}>
						<strong className="font-mono">{machine.dirty_count}</strong> dirty
					</span>
					<span className={machine.error_count > 0 ? "text-destructive" : "text-muted-foreground"}>
						<strong className="font-mono">{machine.error_count}</strong> errors
					</span>
				</div>

				{confirmAction ? (
					<div className="flex items-center gap-2 text-xs">
						<span className="text-destructive">
							{confirmAction === "remove"
								? `Delete ${machine.machine_id} and its history?`
								: `Revoke D1 tokens for ${machine.machine_id}?`}
						</span>
						<button
							type="button"
							onClick={() => void handleConfirm()}
							disabled={busy}
							className="rounded bg-destructive px-2.5 py-1 font-medium text-white hover:bg-destructive/90 disabled:opacity-50"
						>
							Confirm
						</button>
						<button
							type="button"
							onClick={() => setConfirmAction(null)}
							className="rounded border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
						>
							Cancel
						</button>
					</div>
				) : (
					<div className="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => onViewRepos(machine.machine_id)}
							className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-muted"
						>
							View Repos
							<IconArrowRight size={12} />
						</button>
						{!isLocal && (
							<button
								type="button"
								onClick={() => onRescanMachine(machine.machine_id)}
								disabled={busy}
								className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-50"
							>
								<IconRefresh size={12} />
								Rescan Now
							</button>
						)}
						<button
							type="button"
							onClick={() => {
								setDraftName(machine.display_name);
								setEditing(true);
							}}
							disabled={busy}
							className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-50"
						>
							<IconEdit size={12} />
							Rename
						</button>
						<button
							type="button"
							onClick={() => setConfirmAction("revoke")}
							disabled={busy}
							className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-warning hover:bg-warning/10 disabled:opacity-50"
						>
							<IconKeyOff size={12} />
							Revoke Tokens
						</button>
						<button
							type="button"
							onClick={() => setConfirmAction("remove")}
							disabled={busy || isLocal}
							title={isLocal ? "Cannot remove the active local machine" : "Remove machine"}
							className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-40"
						>
							<IconTrash size={12} />
							Remove
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
