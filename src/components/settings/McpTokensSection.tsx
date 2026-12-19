import { IconCopy, IconKey, IconPlus, IconTrash } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { workerCreateMcpToken, workerListMcpTokens, workerRevokeMcpToken } from "@/lib/tauri";
import { formatCacheAge } from "@/types/worker";
import type { McpTokenCreated, McpTokenSummary } from "@/types/worker-admin";

export function McpTokensSection() {
	const [tokens, setTokens] = useState<McpTokenSummary[]>([]);
	const [hidden, setHidden] = useState(false);
	const [label, setLabel] = useState("");
	const [scope, setScope] = useState<"read" | "write">("read");
	const [created, setCreated] = useState<McpTokenCreated | null>(null);
	const [copied, setCopied] = useState(false);
	const [busy, setBusy] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			const res = await workerListMcpTokens();
			setTokens(res.tokens);
			setHidden(false);
			setErrorMsg(null);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			if (msg.includes("403") || msg.includes("401") || msg.includes("not configured")) {
				setHidden(true);
				return;
			}
			setErrorMsg(msg);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	if (hidden) return null;

	async function handleCreate() {
		const trimmed = label.trim();
		if (!trimmed) return;
		setBusy(true);
		setErrorMsg(null);
		setCopied(false);
		try {
			const minted = await workerCreateMcpToken({ label: trimmed, scope });
			setCreated(minted);
			setLabel("");
			await load();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	async function handleRevoke(tokenId: string) {
		setBusy(true);
		setErrorMsg(null);
		try {
			await workerRevokeMcpToken(tokenId);
			await load();
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	async function handleCopy() {
		if (!created) return;
		try {
			await navigator.clipboard.writeText(created.token);
			setCopied(true);
		} catch {
			setErrorMsg("Clipboard write failed; copy the token manually.");
		}
	}

	return (
		<section>
			<h3 className="mb-1 text-lg font-semibold">MCP Access Tokens</h3>
			<p className="mb-4 text-sm text-muted-foreground">
				Create D1-managed bearer tokens for Claude MCP Hub. Raw tokens are shown only once.
			</p>

			<div className="mb-4 flex flex-wrap items-center gap-2">
				<input
					type="text"
					value={label}
					onChange={(e) => setLabel(e.target.value)}
					placeholder="Token label (e.g. Claude Desktop)"
					aria-label="MCP token label"
					className="min-w-[200px] flex-1 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary"
				/>
				<select
					value={scope}
					onChange={(e) => setScope(e.target.value === "write" ? "write" : "read")}
					aria-label="MCP token scope"
					className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary"
				>
					<option value="read">Read-only (Recommended)</option>
					<option value="write">Read + Write</option>
				</select>
				<button
					type="button"
					onClick={() => void handleCreate()}
					disabled={busy || !label.trim()}
					className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
				>
					<IconPlus size={14} />
					Create Token
				</button>
			</div>

			{created && (
				<div className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
					<div className="mb-1.5 flex items-center justify-between gap-2">
						<span className="inline-flex items-center gap-1.5 font-semibold text-warning">
							<IconKey size={13} />
							Save this {created.scope} token now (shown once)
						</span>
						<button
							type="button"
							onClick={() => void handleCopy()}
							className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-xs hover:bg-muted"
						>
							<IconCopy size={12} />
							{copied ? "Copied" : "Copy"}
						</button>
					</div>
					<code className="block break-all rounded bg-background px-2.5 py-1.5 font-mono text-[11px] text-foreground">
						{created.token}
					</code>
				</div>
			)}

			{tokens.length === 0 ? (
				<p className="text-xs text-muted-foreground">No D1-managed MCP tokens created yet.</p>
			) : (
				<div className="space-y-2">
					{tokens.map((t) => (
						<div
							key={t.token_id}
							className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs"
						>
							<div className="min-w-0">
								<div className="flex items-center gap-2">
									<span className="font-medium text-foreground">{t.label}</span>
									<span
										className={
											t.scope === "write"
												? "rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-medium text-warning"
												: "rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary"
										}
									>
										{t.scope === "write" ? "Read + Write" : "Read-only"}
									</span>
									{!t.active && (
										<span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
											Revoked
										</span>
									)}
								</div>
								<p className="mt-0.5 text-muted-foreground">
									Created {formatCacheAge(t.created_at)}
									{t.last_used_at
										? `, last used ${formatCacheAge(t.last_used_at)}`
										: ", never used"}
								</p>
							</div>
							{t.active && (
								<button
									type="button"
									onClick={() => void handleRevoke(t.token_id)}
									disabled={busy}
									className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-50"
								>
									<IconTrash size={12} />
									Revoke
								</button>
							)}
						</div>
					))}
				</div>
			)}

			{errorMsg && <p className="mt-2 text-xs text-destructive">{errorMsg}</p>}
		</section>
	);
}
