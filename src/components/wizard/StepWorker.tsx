import { IconAlertCircle, IconCheck, IconCloud, IconKey, IconLoader2 } from "@tabler/icons-react";
import { useEffect, useId, useState } from "react";
import { PairMachineForm } from "@/components/settings/PairMachineForm";
import {
	workerFetchMachines,
	workerGetConfig,
	workerSaveConfig,
	workerSetToken,
} from "@/lib/tauri";
import type { WorkerConfig } from "@/types/worker";
import { WorkerDeployGuide } from "./WorkerDeployGuide";

interface StepWorkerProps {
	onNext: () => void;
	onBack: () => void;
}

export function StepWorker({ onNext, onBack }: StepWorkerProps) {
	const [mode, setMode] = useState<"pair" | "deploy" | "manual">("pair");
	const [cfg, setCfg] = useState<WorkerConfig | null>(null);
	const [serverUrl, setServerUrl] = useState("");
	const [machineId, setMachineId] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [tokenInput, setTokenInput] = useState("");
	const [redactSubjects, setRedactSubjects] = useState(false);
	const [testing, setTesting] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);

	const urlId = useId();
	const machineIdInputId = useId();
	const displayNameId = useId();
	const tokenId = useId();
	const redactId = useId();

	useEffect(() => {
		let cancelled = false;
		workerGetConfig()
			.then((loaded) => {
				if (cancelled) return;
				setCfg(loaded);
				setServerUrl(loaded.server_url ?? "");
				setMachineId(loaded.machine_id);
				setDisplayName(loaded.display_name);
				setRedactSubjects(loaded.redact_subjects);
			})
			.catch((err) => {
				if (cancelled) return;
				setErrorMsg(err instanceof Error ? err.message : String(err));
			});
		return () => {
			cancelled = true;
		};
	}, []);

	async function handleTestAndSave() {
		const trimmedUrl = serverUrl.trim();
		if (!trimmedUrl) {
			setErrorMsg("Enter your Worker URL or choose Skip (Local only).");
			return;
		}
		if (!trimmedUrl.startsWith("https://") && !trimmedUrl.startsWith("http://localhost")) {
			setErrorMsg("Worker URL must start with https://");
			return;
		}

		setTesting(true);
		setErrorMsg(null);
		setStatusMsg(null);

		try {
			let updated = await workerSaveConfig({
				serverUrl: trimmedUrl,
				machineId: machineId.trim(),
				displayName: displayName.trim(),
				redactSubjects,
			});

			const trimmedToken = tokenInput.trim();
			if (trimmedToken) {
				updated = await workerSetToken(trimmedToken);
				setTokenInput("");
			}
			setCfg(updated);

			if (!updated.has_token) {
				setErrorMsg("Saved Worker URL, but a bearer token is required to connect.");
				return;
			}

			const res = await workerFetchMachines();
			setStatusMsg(`Connected (${res.machines.length} machine(s) registered).`);
			onNext();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setTesting(false);
		}
	}

	return (
		<div className="mx-auto max-w-lg py-6">
			<div className="mb-2 flex items-center gap-2">
				<IconCloud size={22} className="text-primary" />
				<h2 className="text-xl font-bold">Worker Sync (Optional)</h2>
			</div>
			<p className="mb-5 text-sm text-muted-foreground">
				Connect to your personal Cloudflare Worker to track multiple machines and view cross-machine
				status, or skip to run local-only.
			</p>

			<div className="mb-3 grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-card p-1">
				<button
					type="button"
					onClick={() => {
						setMode("pair");
						setErrorMsg(null);
					}}
					className={
						mode === "pair"
							? "rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground"
							: "rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
					}
				>
					Pair with Code
				</button>
				<button
					type="button"
					onClick={() => {
						setMode("deploy");
						setErrorMsg(null);
					}}
					className={
						mode === "deploy"
							? "rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground"
							: "rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
					}
				>
					Deploy New Worker
				</button>
				<button
					type="button"
					onClick={() => {
						setMode("manual");
						setErrorMsg(null);
					}}
					className={
						mode === "manual"
							? "rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground"
							: "rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
					}
				>
					Manual Token
				</button>
			</div>

			{mode === "deploy" ? (
				<WorkerDeployGuide onReadyToPair={() => setMode("pair")} />
			) : mode === "pair" ? (
				<div className="mb-5 rounded-lg border border-border bg-card p-4">
					<PairMachineForm
						initialServerUrl={serverUrl}
						initialMachineId={machineId}
						initialDisplayName={displayName}
						submitLabel="Pair & Continue"
						onPaired={(updatedCfg, count) => {
							setCfg(updatedCfg);
							setServerUrl(updatedCfg.server_url ?? "");
							setMachineId(updatedCfg.machine_id);
							setDisplayName(updatedCfg.display_name);
							setStatusMsg(`Paired (${count} machine(s) registered).`);
							onNext();
						}}
						onError={(msg) => setErrorMsg(msg || null)}
					/>
				</div>
			) : (
				<div className="mb-5 space-y-3 rounded-lg border border-border bg-card p-4">
					<div>
						<label htmlFor={urlId} className="mb-1 block text-xs font-medium text-muted-foreground">
							Worker URL
						</label>
						<input
							id={urlId}
							type="url"
							value={serverUrl}
							onChange={(e) => setServerUrl(e.target.value)}
							placeholder="https://repotracker.your-subdomain.workers.dev"
							className="w-full rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs focus:border-primary focus:outline-none"
						/>
					</div>

					<div className="grid grid-cols-2 gap-3">
						<div>
							<label
								htmlFor={machineIdInputId}
								className="mb-1 block text-xs font-medium text-muted-foreground"
							>
								Machine ID
							</label>
							<input
								id={machineIdInputId}
								type="text"
								value={machineId}
								onChange={(e) => setMachineId(e.target.value)}
								placeholder="my-desktop"
								className="w-full rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs focus:border-primary focus:outline-none"
							/>
						</div>
						<div>
							<label
								htmlFor={displayNameId}
								className="mb-1 block text-xs font-medium text-muted-foreground"
							>
								Display Name
							</label>
							<input
								id={displayNameId}
								type="text"
								value={displayName}
								onChange={(e) => setDisplayName(e.target.value)}
								placeholder="My Desktop"
								className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:border-primary focus:outline-none"
							/>
						</div>
					</div>

					<div>
						<div className="mb-1 flex items-center justify-between">
							<label htmlFor={tokenId} className="text-xs font-medium text-muted-foreground">
								Machine Bearer Token
							</label>
							{cfg?.has_token && (
								<span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
									<IconKey size={11} />
									Configured ({cfg.token_source})
								</span>
							)}
						</div>
						<input
							id={tokenId}
							type="password"
							value={tokenInput}
							onChange={(e) => setTokenInput(e.target.value)}
							placeholder={
								cfg?.has_token
									? "Leave blank to keep stored keychain token..."
									: "Paste machine bearer token to store in keychain..."
							}
							className="w-full rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs focus:border-primary focus:outline-none"
						/>
					</div>

					<label htmlFor={redactId} className="flex cursor-pointer items-center gap-2 pt-1 text-xs">
						<input
							id={redactId}
							type="checkbox"
							checked={redactSubjects}
							onChange={(e) => setRedactSubjects(e.target.checked)}
							className="h-3.5 w-3.5 rounded border-border"
						/>
						<span>Redact commit & stash subjects by default</span>
					</label>
				</div>
			)}

			{errorMsg && (
				<div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
					<IconAlertCircle size={15} className="mt-0.5 shrink-0" />
					<span>{errorMsg}</span>
				</div>
			)}

			{statusMsg && (
				<div className="mb-4 flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-xs text-success">
					<IconCheck size={15} className="shrink-0" />
					<span>{statusMsg}</span>
				</div>
			)}

			<div className="flex justify-between">
				<button
					type="button"
					onClick={onBack}
					className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
				>
					Back
				</button>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={onNext}
						disabled={testing}
						className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
					>
						Skip (Local only)
					</button>
					{mode === "manual" && (
						<button
							type="button"
							onClick={() => void handleTestAndSave()}
							disabled={testing}
							className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
						>
							{testing && <IconLoader2 size={15} className="animate-spin" />}
							Test & Save
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
