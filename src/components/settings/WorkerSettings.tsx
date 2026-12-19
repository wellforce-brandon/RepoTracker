import { IconCheck, IconEyeOff, IconKey } from "@tabler/icons-react";
import { useEffect, useId, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import {
	workerClearToken,
	workerGetConfig,
	workerSaveConfig,
	workerSetToken,
	workerToggleRepoRedaction,
} from "@/lib/tauri";
import type { WorkerConfig } from "@/types/worker";
import { MachineTokenSection } from "./MachineTokenSection";
import { WorkerSettingsModals } from "./WorkerSettingsModals";

interface WorkerSettingsProps {
	onWorkerChanged?: () => Promise<void>;
}

export function WorkerSettings({ onWorkerChanged }: WorkerSettingsProps) {
	const [cfg, setCfg] = useState<WorkerConfig | null>(null);
	const [serverUrl, setServerUrl] = useState("");
	const [machineId, setMachineId] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [scanInterval, setScanInterval] = useState("30");
	const [redactSubjects, setRedactSubjects] = useState(false);
	const [allowRemoteActions, setAllowRemoteActions] = useState(false);
	const [tokenInput, setTokenInput] = useState("");
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [pairOpen, setPairOpen] = useState(false);
	const [redactedOpen, setRedactedOpen] = useState(false);

	const urlId = useId();
	const machineIdInputId = useId();
	const displayNameId = useId();
	const intervalId = useId();
	const redactId = useId();
	const remoteActionsId = useId();

	useEffect(() => {
		workerGetConfig()
			.then((loaded) => {
				setCfg(loaded);
				setServerUrl(loaded.server_url ?? "");
				setMachineId(loaded.machine_id);
				setDisplayName(loaded.display_name);
				setRedactSubjects(loaded.redact_subjects);
				setAllowRemoteActions(loaded.allow_remote_actions === true);
			})
			.catch((err) => setErrorMsg(err instanceof Error ? err.message : String(err)));
		void getConfig("scan_interval_minutes").then((v) => {
			if (v) setScanInterval(v);
		});
	}, []);

	async function runWorkerOp(fn: () => Promise<string>) {
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			setStatusMsg(await fn());
			await onWorkerChanged?.();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		}
	}

	async function handleSaveConfig() {
		await runWorkerOp(async () => {
			const saved = await workerSaveConfig({
				serverUrl: serverUrl.trim() || null,
				machineId: machineId.trim(),
				displayName: displayName.trim(),
				redactSubjects,
				allowRemoteActions,
			});
			setCfg(saved);
			const mins = Number.parseInt(scanInterval, 10);
			if (Number.isFinite(mins) && mins >= 5) {
				await setConfig("scan_interval_minutes", String(mins));
			}
			return "Saved Worker settings.";
		});
	}

	async function handleSaveToken() {
		const trimmed = tokenInput.trim();
		if (!trimmed) return;
		await runWorkerOp(async () => {
			setCfg(await workerSetToken(trimmed));
			setTokenInput("");
			return "Saved token in OS keychain.";
		});
	}

	async function handleClearToken() {
		await runWorkerOp(async () => {
			setCfg(await workerClearToken());
			return "Cleared token from OS keychain.";
		});
	}

	async function handleToggleRedactedRepo(repoKey: string, redacted: boolean) {
		setErrorMsg(null);
		try {
			setCfg(await workerToggleRepoRedaction(repoKey, redacted));
			await onWorkerChanged?.();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		}
	}

	const tokenBadge =
		cfg?.token_source === "keychain"
			? "Stored in OS keychain"
			: cfg?.token_source === "env"
				? "Using REPOTRACKER_TOKEN env var"
				: "Not set";

	return (
		<section className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-xs text-[var(--text-2)]">
					Push snapshots to your personal Worker and read other machines without SSH.
				</p>
				<div className="flex items-center gap-2">
					<button
						type="button"
						onClick={() => setRedactedOpen(true)}
						className="rt-key min-h-[30px] text-xs"
					>
						<IconEyeOff size={13} />
						Redacted Repos ({cfg?.redacted_repos?.length ?? 0})
					</button>
					<button
						type="button"
						onClick={() => setPairOpen(true)}
						className="rt-key min-h-[30px] text-xs"
					>
						<IconKey size={13} />
						Pair with Code...
					</button>
				</div>
			</div>

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="sm:col-span-2">
					<label htmlFor={urlId} className="mb-1 block text-xs font-semibold text-[var(--text)]">
						Worker URL
					</label>
					<input
						id={urlId}
						type="url"
						value={serverUrl}
						onChange={(e) => setServerUrl(e.target.value)}
						placeholder="https://repotracker.your-subdomain.workers.dev"
						className="rt-input w-full px-3 font-mono text-xs"
					/>
				</div>
				<div>
					<label
						htmlFor={machineIdInputId}
						className="mb-1 block text-xs font-semibold text-[var(--text)]"
					>
						Machine ID
					</label>
					<input
						id={machineIdInputId}
						type="text"
						value={machineId}
						onChange={(e) => setMachineId(e.target.value)}
						placeholder="my-desktop"
						className="rt-input w-full px-3 font-mono text-xs"
					/>
				</div>
				<div>
					<label
						htmlFor={displayNameId}
						className="mb-1 block text-xs font-semibold text-[var(--text)]"
					>
						Display Name
					</label>
					<input
						id={displayNameId}
						type="text"
						value={displayName}
						onChange={(e) => setDisplayName(e.target.value)}
						placeholder="My Desktop"
						className="rt-input w-full px-3 text-xs"
					/>
				</div>
				<div className="rt-sunken flex items-center justify-between gap-3 px-3 py-2">
					<label htmlFor={intervalId} className="text-xs font-semibold text-[var(--text)]">
						Scan Interval (min)
					</label>
					<input
						id={intervalId}
						type="number"
						min={5}
						max={1440}
						value={scanInterval}
						onChange={(e) => setScanInterval(e.target.value)}
						className="rt-input min-h-[28px] w-20 px-2 text-xs"
					/>
				</div>
				<label
					htmlFor={redactId}
					className="rt-sunken flex cursor-pointer items-center gap-2 px-3 py-2 text-xs text-[var(--text)]"
				>
					<input
						id={redactId}
						type="checkbox"
						checked={redactSubjects}
						onChange={(e) => setRedactSubjects(e.target.checked)}
						className="h-4 w-4 accent-[var(--accent)]"
					/>
					Redact commit & stash subjects globally
				</label>
				<label
					htmlFor={remoteActionsId}
					className="rt-sunken flex cursor-pointer items-start gap-2 px-3 py-2 text-xs sm:col-span-2"
				>
					<input
						id={remoteActionsId}
						type="checkbox"
						checked={allowRemoteActions}
						onChange={(e) => setAllowRemoteActions(e.target.checked)}
						className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
					/>
					<span>
						<span className="font-semibold text-[var(--text)]">
							Allow remote safe fast-forward & rescan jobs on this machine
						</span>
						<span className="block text-[11px] text-[var(--text-3)]">
							Only strict <code className="font-mono">--ff-only</code> on clean repos and rescans
							are allowed.
						</span>
					</span>
				</label>
			</div>

			<div className="flex items-center gap-3">
				<button type="button" onClick={() => void handleSaveConfig()} className="rt-key-primary">
					<IconCheck size={15} />
					Save Worker Config
				</button>
				{statusMsg && <span className="text-xs text-[var(--success)]">{statusMsg}</span>}
				{errorMsg && <span className="text-xs text-[var(--danger)]">{errorMsg}</span>}
			</div>

			<div className="border-t border-[var(--line)] pt-3">
				<MachineTokenSection
					tokenBadge={tokenBadge}
					tokenInput={tokenInput}
					onTokenInputChange={setTokenInput}
					onSaveToken={() => void handleSaveToken()}
					onClearToken={() => void handleClearToken()}
				/>
			</div>

			<WorkerSettingsModals
				pairOpen={pairOpen}
				redactedOpen={redactedOpen}
				serverUrl={serverUrl}
				machineId={machineId}
				displayName={displayName}
				redactedRepos={cfg?.redacted_repos ?? []}
				onClosePair={() => setPairOpen(false)}
				onCloseRedacted={() => setRedactedOpen(false)}
				onPaired={(updatedCfg, count) => {
					setCfg(updatedCfg);
					setServerUrl(updatedCfg.server_url ?? "");
					setMachineId(updatedCfg.machine_id);
					setDisplayName(updatedCfg.display_name);
					setPairOpen(false);
					setStatusMsg(`Paired cleanly (${count} machine(s) registered).`);
					void onWorkerChanged?.();
				}}
				onError={setErrorMsg}
				onToggleRedactedRepo={handleToggleRedactedRepo}
			/>
		</section>
	);
}
