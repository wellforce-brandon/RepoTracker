import { IconCheck, IconCopy, IconKey, IconLoader2, IconX } from "@tabler/icons-react";
import { useId, useState } from "react";
import { workerCreatePairingCode } from "@/lib/tauri";
import type { PairingCodeCreated } from "@/types/worker-admin";

interface AddMachineModalProps {
	open: boolean;
	workerServerUrl: string | null;
	onClose: () => void;
	onCreated: () => void;
	onBusyChange: (busy: boolean) => void;
}

export function AddMachineModal({
	open,
	workerServerUrl,
	onClose,
	onCreated,
	onBusyChange,
}: AddMachineModalProps) {
	const [suggestedMachineId, setSuggestedMachineId] = useState("");
	const [suggestedDisplayName, setSuggestedDisplayName] = useState("");
	const [expiresMinutes, setExpiresMinutes] = useState("60");
	const [submitting, setSubmitting] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [created, setCreated] = useState<PairingCodeCreated | null>(null);
	const [copiedField, setCopiedField] = useState<string | null>(null);

	const machineInputId = useId();
	const displayInputId = useId();
	const expiresInputId = useId();

	if (!open) return null;

	const workerUrlDisplay =
		workerServerUrl?.trim() || "https://repotracker.repotracker-worker.workers.dev";
	const cliCommand = created ? `repotracker pair ${workerUrlDisplay} ${created.code}` : "";

	async function handleGenerate() {
		setSubmitting(true);
		setErrorMsg(null);
		onBusyChange(true);
		try {
			const mins = Number.parseInt(expiresMinutes, 10);
			const res = await workerCreatePairingCode({
				suggestedMachineId: suggestedMachineId.trim() || null,
				suggestedDisplayName: suggestedDisplayName.trim() || null,
				expiresMinutes: Number.isFinite(mins) ? mins : 60,
			});
			setCreated(res);
			onCreated();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setSubmitting(false);
			onBusyChange(false);
		}
	}

	async function copyText(field: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			setCopiedField(field);
			setTimeout(() => {
				setCopiedField((prev) => (prev === field ? null : prev));
			}, 1500);
		} catch {
			setErrorMsg("Clipboard write failed; copy the text manually.");
		}
	}

	function handleReset() {
		setCreated(null);
		setErrorMsg(null);
		setSuggestedMachineId("");
		setSuggestedDisplayName("");
	}

	return (
		<div
			data-rt-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center p-4"
			style={{ background: "var(--scrim)" }}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-label="Add Connected Machine"
				className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl"
			>
				<div className="mb-4 flex items-center justify-between">
					<div className="flex items-center gap-2">
						<IconKey size={20} className="text-primary" />
						<h2 className="text-lg font-bold">Add Machine</h2>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
						aria-label="Close modal"
					>
						<IconX size={18} />
					</button>
				</div>

				{!created ? (
					<div className="space-y-4">
						<p className="text-xs text-muted-foreground">
							Generate a single-use pairing code to connect another Windows or Linux machine to your
							Worker without touching Cloudflare secrets.
						</p>

						<div className="grid grid-cols-2 gap-3">
							<div>
								<label
									htmlFor={machineInputId}
									className="mb-1 block text-xs font-medium text-muted-foreground"
								>
									Suggested Machine ID (optional)
								</label>
								<input
									id={machineInputId}
									type="text"
									value={suggestedMachineId}
									onChange={(e) => setSuggestedMachineId(e.target.value)}
									placeholder="home-laptop"
									className="w-full rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs focus:border-primary focus:outline-none"
								/>
							</div>
							<div>
								<label
									htmlFor={displayInputId}
									className="mb-1 block text-xs font-medium text-muted-foreground"
								>
									Display Name (optional)
								</label>
								<input
									id={displayInputId}
									type="text"
									value={suggestedDisplayName}
									onChange={(e) => setSuggestedDisplayName(e.target.value)}
									placeholder="Home Laptop"
									className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:border-primary focus:outline-none"
								/>
							</div>
						</div>

						<div>
							<label
								htmlFor={expiresInputId}
								className="mb-1 block text-xs font-medium text-muted-foreground"
							>
								Expires In
							</label>
							<select
								id={expiresInputId}
								value={expiresMinutes}
								onChange={(e) => setExpiresMinutes(e.target.value)}
								className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs focus:border-primary focus:outline-none"
							>
								<option value="15">15 minutes</option>
								<option value="60">60 minutes</option>
								<option value="1440">24 hours</option>
							</select>
						</div>

						{errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}

						<div className="flex justify-end gap-2 pt-2">
							<button
								type="button"
								onClick={onClose}
								className="rounded-lg px-4 py-2 text-xs text-muted-foreground hover:text-foreground"
							>
								Cancel
							</button>
							<button
								type="button"
								onClick={() => void handleGenerate()}
								disabled={submitting}
								className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
							>
								{submitting ? (
									<IconLoader2 size={14} className="animate-spin" />
								) : (
									<IconKey size={14} />
								)}
								Generate Pairing Code
							</button>
						</div>
					</div>
				) : (
					<div className="space-y-4">
						<div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
							<div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
								<span>One-Time Pairing Code</span>
								<span>Valid for {Math.round(created.expires_in_secs / 60)}m</span>
							</div>
							<div className="flex items-center justify-between gap-2">
								<code className="font-mono text-base font-bold tracking-wider text-primary">
									{created.code}
								</code>
								<button
									type="button"
									onClick={() => void copyText("code", created.code)}
									className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-xs hover:bg-muted"
								>
									{copiedField === "code" ? <IconCheck size={12} /> : <IconCopy size={12} />}
									{copiedField === "code" ? "Copied" : "Copy"}
								</button>
							</div>
						</div>

						<div className="space-y-2 rounded-lg border border-border bg-background p-3 text-xs">
							<div className="flex items-center justify-between gap-2">
								<span className="text-muted-foreground">Worker URL</span>
								<button
									type="button"
									onClick={() => void copyText("url", workerUrlDisplay)}
									className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
								>
									{copiedField === "url" ? <IconCheck size={12} /> : <IconCopy size={12} />}
									{copiedField === "url" ? "Copied URL" : "Copy URL"}
								</button>
							</div>
							<p className="truncate font-mono text-[11px]">{workerUrlDisplay}</p>

							<div className="flex items-center justify-between gap-2 pt-1">
								<span className="text-muted-foreground">CLI Command (Linux / Windows)</span>
								<button
									type="button"
									onClick={() => void copyText("cli", cliCommand)}
									className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
								>
									{copiedField === "cli" ? <IconCheck size={12} /> : <IconCopy size={12} />}
									{copiedField === "cli" ? "Copied Command" : "Copy Command"}
								</button>
							</div>
							<pre className="overflow-x-auto rounded bg-muted px-2 py-1.5 font-mono text-[11px]">
								{cliCommand}
							</pre>
						</div>

						<ol className="list-inside list-decimal space-y-1 text-xs text-muted-foreground">
							<li>Install RepoTracker desktop or CLI on the target machine.</li>
							<li>
								In the setup wizard (<strong>Worker Sync</strong>) or <strong>Settings</strong>,
								select <strong>Pair with Code</strong>.
							</li>
							<li>Paste the Worker URL and code, then pair and push a scan.</li>
						</ol>

						{errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}

						<div className="flex justify-between pt-2">
							<button
								type="button"
								onClick={handleReset}
								className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-muted"
							>
								Generate Another
							</button>
							<button
								type="button"
								onClick={onClose}
								className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
							>
								Done
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
