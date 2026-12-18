import { IconClock, IconX } from "@tabler/icons-react";
import type { PairingCodeSummary } from "@/types/worker-admin";

interface PairingCodesSectionProps {
	activeCodes: PairingCodeSummary[];
	inactiveCount: number;
	serverTime: number;
	busy: boolean;
	onCancelCode: (codeId: string) => void;
}

function formatExpiresIn(expiresAtSecs: number, serverTimeSecs: number): string {
	const remaining = Math.max(0, expiresAtSecs - serverTimeSecs);
	if (remaining < 60) return `${remaining}s left`;
	const mins = Math.round(remaining / 60);
	if (mins < 60) return `${mins}m left`;
	return `${Math.round(mins / 60)}h left`;
}

export function PairingCodesSection({
	activeCodes,
	inactiveCount,
	serverTime,
	busy,
	onCancelCode,
}: PairingCodesSectionProps) {
	return (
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
									onClick={() => onCancelCode(c.code_id)}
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
	);
}
