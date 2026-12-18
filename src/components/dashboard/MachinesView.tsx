import { IconClock, IconPlus, IconRefresh, IconServer, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	workerListPairingCodes,
	workerRemoveMachine,
	workerRevokeMachineTokens,
	workerRevokePairingCode,
	workerUpdateMachine,
} from "@/lib/tauri";
import type { WorkerMachineSummary } from "@/types/worker";
import type { PairingCodeSummary } from "@/types/worker-admin";
import { AddMachineModal } from "./AddMachineModal";
import { MachineCard } from "./MachineCard";

interface MachinesViewProps {
	machines: WorkerMachineSummary[];
	localMachineId: string;
	workerServerUrl: string | null;
	workerConfigured: boolean;
	onViewRepos: (machineId: string) => void;
	onOpenSettings: () => void;
	onWorkerChanged: () => Promise<void>;
	onBusyChange: (busy: boolean) => void;
}

function formatExpiresIn(expiresAtSecs: number, serverTimeSecs: number): string {
	const remaining = Math.max(0, expiresAtSecs - serverTimeSecs);
	if (remaining < 60) return `${remaining}s left`;
	const mins = Math.round(remaining / 60);
	if (mins < 60) return `${mins}m left`;
	return `${Math.round(mins / 60)}h left`;
}

export function MachinesView({
	machines,
	localMachineId,
	workerServerUrl,
	workerConfigured,
	onViewRepos,
	onOpenSettings,
	onWorkerChanged,
	onBusyChange,
}: MachinesViewProps) {
	const [codes, setCodes] = useState<PairingCodeSummary[]>([]);
	const [serverTime, setServerTime] = useState(() => Math.floor(Date.now() / 1000));
	const [busy, setBusy] = useState(false);
	const [modalOpen, setModalOpen] = useState(false);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const loadCodes = useCallback(async () => {
		if (!workerConfigured) {
			setCodes([]);
			return;
		}
		setBusy(true);
		onBusyChange(true);
		try {
			const res = await workerListPairingCodes();
			setCodes(res.pairing_codes);
			setServerTime(res.server_time);
			setErrorMsg(null);
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
			onBusyChange(false);
		}
	}, [workerConfigured, onBusyChange]);

	useEffect(() => {
		void loadCodes();
	}, [loadCodes]);

	const sortedMachines = useMemo(() => {
		return [...machines].sort((a, b) => {
			if (a.machine_id === localMachineId && b.machine_id !== localMachineId) return -1;
			if (a.machine_id !== localMachineId && b.machine_id === localMachineId) return 1;
			return a.display_name.localeCompare(b.display_name);
		});
	}, [machines, localMachineId]);

	const activeCodes = useMemo(() => codes.filter((c) => c.status === "active"), [codes]);
	const inactiveCount = codes.length - activeCodes.length;

	async function handleRefreshAll() {
		setBusy(true);
		onBusyChange(true);
		try {
			await onWorkerChanged();
			await loadCodes();
		} finally {
			setBusy(false);
			onBusyChange(false);
		}
	}

	async function handleRename(machineId: string, displayName: string) {
		setBusy(true);
		onBusyChange(true);
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			await workerUpdateMachine({ machineId, displayName });
			setStatusMsg(`Renamed '${machineId}' to '${displayName}'.`);
			await onWorkerChanged();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
			onBusyChange(false);
		}
	}

	async function handleRevokeTokens(machineId: string) {
		setBusy(true);
		onBusyChange(true);
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			const res = await workerRevokeMachineTokens(machineId);
			const baseMsg = `Revoked ${res.revoked_count} D1 token(s) for '${res.machine_id}'.`;
			setStatusMsg(res.note ? `${baseMsg} ${res.note}` : baseMsg);
			await onWorkerChanged();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
			onBusyChange(false);
		}
	}

	async function handleRemove(machineId: string) {
		setBusy(true);
		onBusyChange(true);
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			const res = await workerRemoveMachine(machineId);
			setStatusMsg(`Removed '${res.machine_id}' (${res.deleted_snapshots} snapshot(s) purged).`);
			await onWorkerChanged();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
			onBusyChange(false);
		}
	}

	async function handleCancelCode(codeId: string) {
		setBusy(true);
		onBusyChange(true);
		setErrorMsg(null);
		try {
			await workerRevokePairingCode(codeId);
			await loadCodes();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
			onBusyChange(false);
		}
	}

	if (!workerConfigured) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 text-center">
				<IconServer size={36} className="text-muted-foreground" />
				<h2 className="text-base font-semibold">Cloudflare Worker Sync Not Configured</h2>
				<p className="max-w-md text-sm text-muted-foreground">
					Connect this installation to your personal Worker (using a pairing code or bearer token)
					to view and enroll other machines across hosts.
				</p>
				<button
					type="button"
					onClick={onOpenSettings}
					className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
				>
					Open Settings
				</button>
			</div>
		);
	}

	return (
		<div className="h-full space-y-6 overflow-y-auto pr-1">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-sm text-muted-foreground">
					{sortedMachines.length} connected machine{sortedMachines.length === 1 ? "" : "s"}
				</p>
				<div className="flex items-center gap-2">
					<button
						type="button"
						onClick={() => void handleRefreshAll()}
						disabled={busy}
						className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
					>
						<IconRefresh size={14} className={busy ? "animate-spin" : ""} />
						Refresh
					</button>
					<button
						type="button"
						onClick={() => setModalOpen(true)}
						className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
					>
						<IconPlus size={14} />
						Add Machine
					</button>
				</div>
			</div>

			{statusMsg && (
				<div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
					{statusMsg}
				</div>
			)}
			{errorMsg && (
				<div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
					{errorMsg}
				</div>
			)}

			<div className="space-y-3">
				{sortedMachines.map((machine) => (
					<MachineCard
						key={machine.machine_id}
						machine={machine}
						isLocal={machine.machine_id === localMachineId}
						busy={busy}
						onViewRepos={onViewRepos}
						onRename={handleRename}
						onRevokeTokens={handleRevokeTokens}
						onRemove={handleRemove}
					/>
				))}
			</div>

			<section className="rounded-lg border border-border bg-card p-4">
				<div className="mb-3 flex items-center justify-between">
					<div className="flex items-center gap-2">
						<IconClock size={16} className="text-muted-foreground" />
						<h3 className="text-sm font-semibold">Pending Pairing Codes</h3>
					</div>
					{inactiveCount > 0 && (
						<span className="text-xs text-muted-foreground">{inactiveCount} used or expired</span>
					)}
				</div>

				{activeCodes.length === 0 ? (
					<p className="text-xs text-muted-foreground">
						No active pairing codes. Click <strong>Add Machine</strong> or ask Claude via MCP to
						generate one.
					</p>
				) : (
					<div className="space-y-2">
						{activeCodes.map((c) => (
							<div
								key={c.code_id}
								className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs"
							>
								<div className="flex flex-wrap items-center gap-2">
									<code className="font-mono font-semibold text-primary">{c.code_hint}</code>
									<code className="text-[11px] text-muted-foreground">{c.code_id}</code>
									{c.suggested_machine_id && (
										<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
											for {c.suggested_machine_id}
										</span>
									)}
									<span className="text-muted-foreground">by {c.created_by}</span>
								</div>
								<div className="flex items-center gap-3">
									<span className="text-muted-foreground">
										{formatExpiresIn(c.expires_at, serverTime)}
									</span>
									<button
										type="button"
										onClick={() => void handleCancelCode(c.code_id)}
										disabled={busy}
										className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
									>
										<IconX size={12} />
										Cancel
									</button>
								</div>
							</div>
						))}
					</div>
				)}
			</section>

			<AddMachineModal
				open={modalOpen}
				workerServerUrl={workerServerUrl}
				onClose={() => setModalOpen(false)}
				onCreated={() => void loadCodes()}
				onBusyChange={onBusyChange}
			/>
		</div>
	);
}
