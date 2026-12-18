import { IconAlertTriangle, IconKey } from "@tabler/icons-react";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { workerRedeemPairingCode } from "@/lib/tauri";
import type { WorkerConfig } from "@/types/worker";

interface AuthRepairBannerProps {
	workerConfig: WorkerConfig | null;
	remoteError: string | null;
	attentionError: string | null;
	onRepaired: () => Promise<void>;
}

function isAuthErrorMessage(msg: string | null | undefined): boolean {
	if (!msg) return false;
	const lower = msg.toLowerCase();
	return lower.includes("401") || lower.includes("unauthorized") || lower.includes("revoked");
}

export function AuthRepairBanner({
	workerConfig,
	remoteError,
	attentionError,
	onRepaired,
}: AuthRepairBannerProps) {
	const [eventError, setEventError] = useState<string | null>(null);
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [errMsg, setErrMsg] = useState<string | null>(null);
	const [okMsg, setOkMsg] = useState<string | null>(null);

	useEffect(() => {
		let unlisten: (() => void) | undefined;
		listen<string>("worker:auth_error", (ev) => {
			setEventError(ev.payload || "Worker returned 401 Unauthorized");
		})
			.then((fn) => {
				unlisten = fn;
			})
			.catch(() => {
				// Ignore event setup errors outside Tauri runtime
			});
		return () => {
			unlisten?.();
		};
	}, []);

	const hasAuthError =
		isAuthErrorMessage(eventError) ||
		isAuthErrorMessage(remoteError) ||
		isAuthErrorMessage(attentionError);

	if (!workerConfig?.server_url || (!hasAuthError && !okMsg)) {
		return null;
	}

	async function handleRepair() {
		const trimmed = code.trim();
		const serverUrl = workerConfig?.server_url;
		if (!trimmed || !serverUrl || !workerConfig) return;
		setBusy(true);
		setErrMsg(null);
		setOkMsg(null);
		try {
			await workerRedeemPairingCode({
				serverUrl,
				code: trimmed,
				machineId: workerConfig.machine_id,
				displayName: workerConfig.display_name,
			});
			setCode("");
			setEventError(null);
			setOkMsg("Re-paired this machine cleanly.");
			await onRepaired();
		} catch (err) {
			setErrMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	if (!hasAuthError && okMsg) {
		return (
			<div className="mx-6 mt-4 rounded-lg border border-success/30 bg-success/10 px-4 py-2 text-xs text-success">
				{okMsg}
			</div>
		);
	}

	return (
		<div className="mx-6 mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-start gap-2 text-destructive">
					<IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
					<div>
						<p className="font-semibold">Machine authentication rejected (401)</p>
						<p className="mt-0.5 text-muted-foreground">
							Generate a pairing code on another paired machine or via MCP, then paste it here to
							re-pair <code className="font-mono">{workerConfig.machine_id}</code>.
						</p>
					</div>
				</div>
				<div className="flex items-center gap-2">
					<input
						type="text"
						value={code}
						onChange={(e) => setCode(e.target.value)}
						placeholder="RT-XXXX-XXXX-XXXX"
						aria-label="Pairing code"
						className="w-44 rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus:border-primary"
					/>
					<button
						type="button"
						onClick={() => void handleRepair()}
						disabled={busy || !code.trim()}
						className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
					>
						<IconKey size={13} />
						{busy ? "Re-pairing..." : "Re-pair this machine"}
					</button>
				</div>
			</div>
			{errMsg && <p className="mt-2 text-destructive">{errMsg}</p>}
		</div>
	);
}
