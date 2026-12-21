import { IconAlertTriangle, IconServer, IconTerminal2 } from "@tabler/icons-react";

export interface ReposRemoteEmptyStateProps {
	kind: "error" | "ssh-empty";
	machineName: string;
	errorText?: string | null;
	loading: boolean;
	onRetry: () => void;
}

export function ReposRemoteEmptyState({
	kind,
	machineName,
	errorText,
	loading,
	onRetry,
}: ReposRemoteEmptyStateProps) {
	if (kind === "error") {
		return (
			<div className="rt-panel flex flex-col gap-3 border-[var(--danger)]/40 bg-[var(--danger)]/10 p-5 text-sm">
				<div className="flex items-center gap-2 font-semibold text-[var(--danger)]">
					<IconAlertTriangle size={18} />
					Failed to load remote data for {machineName}
				</div>
				<pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-2)]">
					{errorText}
				</pre>
				<div>
					<button type="button" onClick={onRetry} className="rt-key-primary">
						Retry
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className="rt-panel flex h-full flex-col items-center justify-center gap-3 text-center">
			<IconServer size={34} className="text-[var(--text-3)]" />
			<p className="text-sm text-[var(--text-2)]">
				{loading
					? `Running repotracker scan on ${machineName} via SSH...`
					: `No snapshot loaded for ${machineName} yet.`}
			</p>
			{!loading && (
				<button type="button" onClick={onRetry} className="rt-key-primary">
					<IconTerminal2 size={15} />
					Pull via SSH
				</button>
			)}
		</div>
	);
}
