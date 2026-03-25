import { cn } from "@/lib/cn";
import type { SyncStatus } from "@/hooks/useRepos";

interface StatusBadgeProps {
	status: SyncStatus;
	aheadCount?: number;
	behindCount?: number;
}

const STATUS_CONFIG: Record<SyncStatus, { label: string; className: string }> = {
	synced: { label: "Synced", className: "bg-success/20 text-success" },
	ahead: { label: "ahead", className: "bg-primary/20 text-primary" },
	behind: { label: "behind", className: "bg-warning/20 text-warning" },
	diverged: { label: "Diverged", className: "bg-destructive/20 text-destructive" },
	local_only: { label: "Local only", className: "bg-muted text-muted-foreground" },
	remote_only: { label: "GitHub only", className: "bg-muted text-muted-foreground" },
	unknown: { label: "Unknown", className: "bg-muted text-muted-foreground" },
};

export function StatusBadge({ status, aheadCount = 0, behindCount = 0 }: StatusBadgeProps) {
	const config = STATUS_CONFIG[status];

	let label = config.label;
	if (status === "ahead" && aheadCount > 0) label = `${aheadCount} ahead`;
	if (status === "behind" && behindCount > 0) label = `${behindCount} behind`;

	return (
		<span
			className={cn(
				"inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
				config.className,
			)}
		>
			{label}
		</span>
	);
}
