import type { SyncStatus } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";

interface StatusBadgeProps {
	status: SyncStatus;
	aheadCount?: number;
	behindCount?: number;
}

const STATUS_CONFIG: Record<SyncStatus, { label: string; className: string }> = {
	synced: {
		label: "Synced",
		className: "border border-success/30 bg-success/12 text-success",
	},
	ahead: {
		label: "ahead",
		className: "border border-[var(--info)]/35 bg-[var(--info)]/12 text-[var(--info)]",
	},
	behind: {
		label: "behind",
		className: "border border-warning/35 bg-warning/12 text-warning",
	},
	diverged: {
		label: "Diverged",
		className: "border border-destructive/35 bg-destructive/12 text-destructive",
	},
	local_only: {
		label: "Local only",
		className: "border border-[var(--line)] bg-[var(--well)] text-[var(--text-2)]",
	},
	remote_only: {
		label: "GitHub only",
		className: "border border-[var(--line)] bg-[var(--well)] text-[var(--text-2)]",
	},
	unknown: {
		label: "Unknown",
		className: "border border-[var(--line)] bg-[var(--well)] text-[var(--text-3)]",
	},
};

export function StatusBadge({ status, aheadCount = 0, behindCount = 0 }: StatusBadgeProps) {
	const config = STATUS_CONFIG[status];

	let label = config.label;
	if (status === "ahead" && aheadCount > 0) label = `${aheadCount} ahead`;
	if (status === "behind" && behindCount > 0) label = `${behindCount} behind`;

	return (
		<span
			className={cn(
				"inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold leading-tight",
				config.className,
			)}
		>
			{label}
		</span>
	);
}
