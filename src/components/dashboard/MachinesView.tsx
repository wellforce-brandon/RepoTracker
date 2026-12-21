import {
	IconKey,
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconPlus,
	IconRefresh,
	IconServer,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ViewIntroHeader } from "@/components/ui/ViewIntroHeader";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { useRemoteJobs } from "@/hooks/useRemoteJobs";
import { cn } from "@/lib/cn";
import {
	workerListPairingCodes,
	workerRemoveMachine,
	workerRevokeMachineTokens,
	workerRevokePairingCode,
	workerUpdateMachine,
} from "@/lib/tauri";
import { getChromeCopy, getWorkspaceCopy } from "@/lib/ui-copy";
import type { WorkerMachineSummary } from "@/types/worker";
import type { PairingCodeSummary } from "@/types/worker-admin";
import { MachineInspector } from "./MachineInspector";
import { MachinesTable } from "./MachinesTable";
import { MachinesViewModals } from "./MachinesViewModals";
import { RemotePullJobsBanner } from "./RemotePullJobsBanner";

interface MachinesViewProps {
	machines: WorkerMachineSummary[];
	localMachineId: string;
	workerServerUrl: string | null;
	workerConfigured: boolean;
	inspectorOpen: boolean;
	onToggleInspector: () => void;
	onViewRepos: (machineId: string) => void;
	onOpenSettings: () => void;
	onWorkerChanged: () => Promise<void>;
	onBusyChange: (busy: boolean) => void;
}

export function MachinesView(props: MachinesViewProps) {
	const { mode, isEveryday } = useExperienceMode();
	const copy = getWorkspaceCopy("machines", mode);
	const chrome = getChromeCopy(mode);
	const [codes, setCodes] = useState<PairingCodeSummary[]>([]);
	const [serverTime, setServerTime] = useState(() => Math.floor(Date.now() / 1000));
	const [busy, setBusy] = useState(false);
	const [modalOpen, setModalOpen] = useState(false);
	const [codesOpen, setCodesOpen] = useState(false);
	const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const remoteJobs = useRemoteJobs({
		enabled: props.workerConfigured,
		onJobCompleted: props.onWorkerChanged,
	});

	const loadCodes = useCallback(async () => {
		if (!props.workerConfigured) {
			setCodes([]);
			return;
		}
		setBusy(true);
		try {
			const res = await workerListPairingCodes();
			setCodes(res.pairing_codes);
			setServerTime(res.server_time);
			setErrorMsg(null);
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}, [props.workerConfigured]);

	useEffect(() => {
		void loadCodes();
	}, [loadCodes]);
	useEffect(() => {
		props.onBusyChange(busy || remoteJobs.busyLabel !== null);
		return () => props.onBusyChange(false);
	}, [busy, remoteJobs.busyLabel, props.onBusyChange]);

	const sortedMachines = useMemo(
		() =>
			[...props.machines].sort((a, b) => {
				if (a.machine_id === props.localMachineId) return -1;
				if (b.machine_id === props.localMachineId) return 1;
				return a.display_name.localeCompare(b.display_name);
			}),
		[props.machines, props.localMachineId],
	);
	const activeCodes = useMemo(() => codes.filter((c) => c.status === "active"), [codes]);
	const inactiveCount = codes.length - activeCodes.length;
	const isLocalAdmin =
		props.machines.find((m) => m.machine_id === props.localMachineId)?.role === "admin";
	const selectedMachine =
		sortedMachines.find((m) => m.machine_id === selectedMachineId) ?? sortedMachines[0] ?? null;

	async function runAction(fn: () => Promise<string | null>) {
		setBusy(true);
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			const msg = await fn();
			if (msg) setStatusMsg(msg);
			await props.onWorkerChanged();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	async function handleRefreshAll() {
		setBusy(true);
		try {
			await props.onWorkerChanged();
			await loadCodes();
			await remoteJobs.refreshJobs();
		} finally {
			setBusy(false);
		}
	}

	const introHeader = (
		<ViewIntroHeader
			title={copy.title}
			subtitle={copy.subtitle}
			helpTitle={copy.helpTitle}
			helpBody={copy.helpBody}
			helpBullets={copy.helpBullets}
			badge={
				props.workerConfigured ? (
					<span className="rounded-full border border-[var(--line)] bg-[var(--well)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-2)]">
						{sortedMachines.length} connected
					</span>
				) : undefined
			}
		/>
	);

	const handleRename = (machineId: string, displayName: string) =>
		runAction(async () => {
			await workerUpdateMachine({ machineId, displayName });
			return `Renamed '${machineId}' to '${displayName}'.`;
		});
	const handleUpdateJobPolicy = (
		machineId: string,
		acceptJobsFrom: "any" | "mcp_only" | string[],
	) =>
		runAction(async () => {
			await workerUpdateMachine({ machineId, acceptJobsFrom });
			return `Updated job policy for '${machineId}'.`;
		});
	const handleRevokeTokens = (machineId: string) =>
		runAction(async () => {
			const res = await workerRevokeMachineTokens(machineId);
			return `Revoked ${res.revoked_count} D1 token(s) for '${res.machine_id}'.${res.note ? ` ${res.note}` : ""}`;
		});
	const handleRemove = (machineId: string) =>
		runAction(async () => {
			const res = await workerRemoveMachine(machineId);
			return `Removed '${res.machine_id}' (${res.deleted_snapshots} snapshot(s) purged).`;
		});

	if (!props.workerConfigured) {
		return (
			<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
				{introHeader}
				<div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
					<IconServer size={38} className="text-[var(--text-3)]" />
					<h2 className="rt-display text-3xl text-[var(--text)]">{copy.title}</h2>
					<p className="max-w-md text-sm text-[var(--text-2)]">
						{isEveryday
							? "Connect this computer to your sync server in Settings to see and pair your other computers."
							: "Connect this installation to your personal Worker (using a pairing code or bearer token) to view and enroll other machines across hosts."}
					</p>
					<button type="button" onClick={props.onOpenSettings} className="rt-key-primary">
						Open Settings
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
			{introHeader}
			<WorkspaceFrame
				inspectorOpen={props.inspectorOpen}
				header={
					<>
						<div className="flex-1" />
						<button type="button" onClick={() => setCodesOpen(true)} className="rt-key">
							<IconKey size={14} /> Pairing Codes ({activeCodes.length})
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => void handleRefreshAll()}
							className="rt-key"
						>
							<IconRefresh size={14} className={busy ? "animate-spin" : ""} /> Refresh
						</button>
						<button
							type="button"
							aria-pressed={props.inspectorOpen}
							title={chrome.detailsToggleTooltip}
							onClick={props.onToggleInspector}
							className={cn("rt-key px-2.5", props.inspectorOpen && "rt-key-active")}
						>
							{props.inspectorOpen ? (
								<IconLayoutSidebarRightCollapse size={15} />
							) : (
								<IconLayoutSidebarRightExpand size={15} />
							)}
							<span>{chrome.detailsToggleLabel}</span>
						</button>
						<button type="button" onClick={() => setModalOpen(true)} className="rt-key-primary">
							<IconPlus size={14} /> {isEveryday ? "Add Computer" : "Add Machine"}
						</button>
					</>
				}
				banner={
					<div className="space-y-2">
						<RemotePullJobsBanner
							activeJobs={remoteJobs.activeJobs}
							recentDoneJobs={remoteJobs.recentDoneJobs}
							warning={remoteJobs.warning}
							error={remoteJobs.error}
							onCancelJob={(id) => void remoteJobs.cancelJob(id)}
							onDismissJob={remoteJobs.dismissJob}
						/>
						{statusMsg && (
							<div className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-3 py-2 text-xs text-[var(--success)]">
								{statusMsg}
							</div>
						)}
						{errorMsg && (
							<div className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
								{errorMsg}
							</div>
						)}
					</div>
				}
				center={
					<MachinesTable
						machines={sortedMachines}
						selectedMachineId={selectedMachine?.machine_id ?? null}
						onSelect={setSelectedMachineId}
					/>
				}
				inspector={
					<MachineInspector
						machine={selectedMachine}
						isLocal={selectedMachine?.machine_id === props.localMachineId}
						canEditPolicy={Boolean(
							selectedMachine &&
								(isLocalAdmin || selectedMachine.machine_id === props.localMachineId),
						)}
						busy={busy}
						onClose={props.onToggleInspector}
						onViewRepos={props.onViewRepos}
						onRescanMachine={(id) => void remoteJobs.queueRescan(id, true).catch(() => {})}
						onRename={handleRename}
						onUpdateJobPolicy={handleUpdateJobPolicy}
						onRevokeTokens={handleRevokeTokens}
						onRemove={handleRemove}
					/>
				}
			/>

			<MachinesViewModals
				codesOpen={codesOpen}
				modalOpen={modalOpen}
				activeCodes={activeCodes}
				inactiveCount={inactiveCount}
				serverTime={serverTime}
				busy={busy}
				workerServerUrl={props.workerServerUrl}
				onCloseCodes={() => setCodesOpen(false)}
				onCloseAdd={() => setModalOpen(false)}
				onCancelCode={(id) =>
					void workerRevokePairingCode(id)
						.then(loadCodes)
						.catch((err) => setErrorMsg(err instanceof Error ? err.message : String(err)))
				}
				onCreated={() => void loadCodes()}
				onBusyChange={props.onBusyChange}
			/>
		</div>
	);
}
