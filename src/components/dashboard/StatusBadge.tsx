import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { SyncStatus } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { getSyncStatusCopy } from "@/lib/ui-copy";

interface StatusBadgeProps {
	status: SyncStatus;
	aheadCount?: number;
	behindCount?: number;
}

const STATUS_CLASSES: Record<SyncStatus, string> = {
	synced: "border border-success/30 bg-success/12 text-success",
	ahead: "border border-[var(--info)]/35 bg-[var(--info)]/12 text-[var(--info)]",
	behind: "border border-warning/35 bg-warning/12 text-warning",
	diverged: "border border-destructive/35 bg-destructive/12 text-destructive",
	local_only: "border border-[var(--line)] bg-[var(--well)] text-[var(--text-2)]",
	remote_only: "border border-[var(--line)] bg-[var(--well)] text-[var(--text-2)]",
	unknown: "border border-[var(--line)] bg-[var(--well)] text-[var(--text-3)]",
};

export function StatusBadge({ status, aheadCount = 0, behindCount = 0 }: StatusBadgeProps) {
	const { mode } = useExperienceMode();
	const copy = getSyncStatusCopy(status, aheadCount, behindCount, mode);

	return (
		<span
			title={`${copy.description} (${copy.technicalLabel})`}
			className={cn(
				"inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold leading-tight",
				STATUS_CLASSES[status],
			)}
		>
			{copy.label}
		</span>
	);
}
