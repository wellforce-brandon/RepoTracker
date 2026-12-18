import { IconKey, IconLoader2 } from "@tabler/icons-react";
import { useEffect, useId, useState } from "react";
import { workerFetchMachines, workerRedeemPairingCode } from "@/lib/tauri";
import type { WorkerConfig } from "@/types/worker";

interface PairMachineFormProps {
	initialServerUrl?: string;
	initialMachineId?: string;
	initialDisplayName?: string;
	submitLabel?: string;
	onPaired: (cfg: WorkerConfig, machineCount: number) => void;
	onError?: (msg: string) => void;
}

export function PairMachineForm({
	initialServerUrl = "",
	initialMachineId = "",
	initialDisplayName = "",
	submitLabel = "Pair & Connect",
	onPaired,
	onError,
}: PairMachineFormProps) {
	const [serverUrl, setServerUrl] = useState(initialServerUrl);
	const [code, setCode] = useState("");
	const [machineId, setMachineId] = useState(initialMachineId);
	const [displayName, setDisplayName] = useState(initialDisplayName);
	const [pairing, setPairing] = useState(false);

	const urlId = useId();
	const codeId = useId();
	const machineIdInput = useId();
	const displayNameInput = useId();

	useEffect(() => {
		if (!serverUrl && initialServerUrl) setServerUrl(initialServerUrl);
	}, [serverUrl, initialServerUrl]);

	useEffect(() => {
		if (!machineId && initialMachineId) setMachineId(initialMachineId);
	}, [machineId, initialMachineId]);

	useEffect(() => {
		if (!displayName && initialDisplayName) setDisplayName(initialDisplayName);
	}, [displayName, initialDisplayName]);

	async function handlePair() {
		const trimmedUrl = serverUrl.trim();
		const trimmedCode = code.trim();
		const trimmedMachine = machineId.trim();
		if (!trimmedUrl) {
			onError?.("Enter your Worker URL.");
			return;
		}
		if (!trimmedCode) {
			onError?.("Enter a one-time pairing code (RT-XXXX-XXXX-XXXX).");
			return;
		}
		if (!trimmedMachine) {
			onError?.("Enter a Machine ID slug (e.g. home-laptop).");
			return;
		}

		setPairing(true);
		onError?.("");
		try {
			const updated = await workerRedeemPairingCode({
				serverUrl: trimmedUrl,
				code: trimmedCode,
				machineId: trimmedMachine,
				displayName: displayName.trim() || null,
			});
			const machinesRes = await workerFetchMachines();
			setCode("");
			onPaired(updated, machinesRes.machines.length);
		} catch (err) {
			onError?.(err instanceof Error ? err.message : String(err));
		} finally {
			setPairing(false);
		}
	}

	return (
		<div className="space-y-3">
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

			<div>
				<label htmlFor={codeId} className="mb-1 block text-xs font-medium text-muted-foreground">
					One-Time Pairing Code
				</label>
				<input
					id={codeId}
					type="text"
					value={code}
					onChange={(e) => setCode(e.target.value)}
					placeholder="RT-XXXX-XXXX-XXXX"
					className="w-full rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs uppercase tracking-wider focus:border-primary focus:outline-none"
				/>
			</div>

			<div className="grid grid-cols-2 gap-3">
				<div>
					<label
						htmlFor={machineIdInput}
						className="mb-1 block text-xs font-medium text-muted-foreground"
					>
						Machine ID
					</label>
					<input
						id={machineIdInput}
						type="text"
						value={machineId}
						onChange={(e) => setMachineId(e.target.value)}
						placeholder="home-laptop"
						className="w-full rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs focus:border-primary focus:outline-none"
					/>
				</div>
				<div>
					<label
						htmlFor={displayNameInput}
						className="mb-1 block text-xs font-medium text-muted-foreground"
					>
						Display Name
					</label>
					<input
						id={displayNameInput}
						type="text"
						value={displayName}
						onChange={(e) => setDisplayName(e.target.value)}
						placeholder="Home Laptop"
						className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:border-primary focus:outline-none"
					/>
				</div>
			</div>

			<button
				type="button"
				onClick={() => void handlePair()}
				disabled={pairing}
				className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
			>
				{pairing ? <IconLoader2 size={14} className="animate-spin" /> : <IconKey size={14} />}
				{pairing ? "Pairing..." : submitLabel}
			</button>
		</div>
	);
}
