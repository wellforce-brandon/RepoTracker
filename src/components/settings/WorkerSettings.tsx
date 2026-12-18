import { IconCheck, IconKey, IconTrash } from "@tabler/icons-react";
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
import { PairMachineForm } from "./PairMachineForm";
import { RedactedReposList } from "./RedactedReposList";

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
	const [tokenInput, setTokenInput] = useState("");
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [showPairForm, setShowPairForm] = useState(false);

	const urlId = useId();
	const machineIdInputId = useId();
	const displayNameId = useId();
	const intervalId = useId();
	const tokenId = useId();
	const redactId = useId();

	useEffect(() => {
		workerGetConfig()
			.then((loaded) => {
				setCfg(loaded);
				setServerUrl(loaded.server_url ?? "");
				setMachineId(loaded.machine_id);
				setDisplayName(loaded.display_name);
				setRedactSubjects(loaded.redact_subjects);
			})
			.catch((err) => setErrorMsg(err instanceof Error ? err.message : String(err)));

		getConfig("scan_interval_minutes").then((v) => {
			if (v) setScanInterval(v);
		});
	}, []);

	async function handleSaveConfig() {
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			const saved = await workerSaveConfig({
				serverUrl: serverUrl.trim() || null,
				machineId: machineId.trim(),
				displayName: displayName.trim(),
				redactSubjects,
			});
			setCfg(saved);
			const mins = Number.parseInt(scanInterval, 10);
			if (Number.isFinite(mins) && mins >= 5) {
				await setConfig("scan_interval_minutes", String(mins));
			}
			setStatusMsg("Saved Worker settings.");
			await onWorkerChanged?.();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		}
	}

	async function handleSaveToken() {
		const trimmed = tokenInput.trim();
		if (!trimmed) return;
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			const updated = await workerSetToken(trimmed);
			setCfg(updated);
			setTokenInput("");
			setStatusMsg("Saved token in OS keychain.");
			await onWorkerChanged?.();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		}
	}

	async function handleClearToken() {
		setErrorMsg(null);
		setStatusMsg(null);
		try {
			const updated = await workerClearToken();
			setCfg(updated);
			setStatusMsg("Cleared token from OS keychain.");
			await onWorkerChanged?.();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		}
	}

	async function handleToggleRedactedRepo(repoKey: string, redacted: boolean) {
		setErrorMsg(null);
		try {
			const updated = await workerToggleRepoRedaction(repoKey, redacted);
			setCfg(updated);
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
		<section>
			<div className="mb-4 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h3 className="mb-1 text-lg font-semibold">Cloudflare Worker Sync</h3>
					<p className="text-sm text-muted-foreground">
						Push snapshots to your personal Worker and read other machines without SSH.
					</p>
				</div>
				<button
					type="button"
					onClick={() => setShowPairForm((prev) => !prev)}
					className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
				>
					<IconKey size={14} />
					{showPairForm ? "Close Pairing" : "Pair with a Pairing Code"}
				</button>
			</div>

			{showPairForm && (
				<div className="mb-4 rounded-lg border border-primary/30 bg-card p-4">
					<PairMachineForm
						initialServerUrl={serverUrl}
						initialMachineId={machineId}
						initialDisplayName={displayName}
						submitLabel="Pair This Machine"
						onPaired={(updatedCfg, count) => {
							setCfg(updatedCfg);
							setServerUrl(updatedCfg.server_url ?? "");
							setMachineId(updatedCfg.machine_id);
							setDisplayName(updatedCfg.display_name);
							setShowPairForm(false);
							setStatusMsg(`Paired cleanly (${count} machine(s) registered).`);
							void onWorkerChanged?.();
						}}
						onError={(msg) => setErrorMsg(msg || null)}
					/>
				</div>
			)}

			<div className="space-y-4">
				<div>
					<label htmlFor={urlId} className="mb-1 block text-sm font-medium">
						Worker URL
					</label>
					<input
						id={urlId}
						type="url"
						value={serverUrl}
						onChange={(e) => setServerUrl(e.target.value)}
						placeholder="https://repotracker.your-subdomain.workers.dev"
						className="w-full rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary"
					/>
				</div>

				<div className="grid grid-cols-2 gap-4">
					<div>
						<label htmlFor={machineIdInputId} className="mb-1 block text-sm font-medium">
							Machine ID
						</label>
						<input
							id={machineIdInputId}
							type="text"
							value={machineId}
							onChange={(e) => setMachineId(e.target.value)}
							placeholder="colt-shine"
							className="w-full rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary"
						/>
					</div>
					<div>
						<label htmlFor={displayNameId} className="mb-1 block text-sm font-medium">
							Display Name
						</label>
						<input
							id={displayNameId}
							type="text"
							value={displayName}
							onChange={(e) => setDisplayName(e.target.value)}
							placeholder="Colt-Shine"
							className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
						/>
					</div>
				</div>

				<div className="flex items-center justify-between gap-4">
					<div>
						<label htmlFor={intervalId} className="mb-1 block text-sm font-medium">
							Scan Interval (minutes)
						</label>
						<input
							id={intervalId}
							type="number"
							min={5}
							max={1440}
							value={scanInterval}
							onChange={(e) => setScanInterval(e.target.value)}
							className="w-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
						/>
					</div>

					<label htmlFor={redactId} className="flex items-center gap-2 text-sm">
						<input
							id={redactId}
							type="checkbox"
							checked={redactSubjects}
							onChange={(e) => setRedactSubjects(e.target.checked)}
							className="h-4 w-4 rounded border-border"
						/>
						Redact commit & stash subjects
					</label>
				</div>

				<button
					type="button"
					onClick={handleSaveConfig}
					className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
				>
					<IconCheck size={16} />
					Save Worker Config
				</button>

				<div className="border-t border-border pt-4">
					<div className="mb-1 flex items-center justify-between">
						<label htmlFor={tokenId} className="text-sm font-medium">
							Machine Bearer Token
						</label>
						<span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
							<IconKey size={12} />
							{tokenBadge}
						</span>
					</div>
					<div className="flex items-center gap-2">
						<input
							id={tokenId}
							type="password"
							value={tokenInput}
							onChange={(e) => setTokenInput(e.target.value)}
							placeholder="Paste bearer token to store in keychain..."
							className="flex-1 rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary"
						/>
						<button
							type="button"
							onClick={handleSaveToken}
							disabled={!tokenInput.trim()}
							className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
						>
							Save Token
						</button>
						<button
							type="button"
							onClick={handleClearToken}
							className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
							title="Clear token from keychain"
						>
							<IconTrash size={14} />
							Clear
						</button>
					</div>
				</div>

				<RedactedReposList repos={cfg?.redacted_repos ?? []} onToggle={handleToggleRedactedRepo} />

				{statusMsg && <p className="text-xs text-success">{statusMsg}</p>}
				{errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}
			</div>
		</section>
	);
}
