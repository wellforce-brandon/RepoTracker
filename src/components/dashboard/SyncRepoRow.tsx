import { IconAlertTriangle, IconCheck, IconClock, IconLoader2 } from "@tabler/icons-react";
import type { RepoSyncStatus, SyncRepoState } from "@/hooks/useSync";

interface SyncRepoRowProps {
	repo: SyncRepoState;
	innerRef?: React.Ref<HTMLDivElement>;
}

const STATUS_CONFIG: Record<
	RepoSyncStatus,
	{
		label: string;
		barWidth: string;
		barColor: string;
		icon: typeof IconClock;
		iconClass: string;
		animate: boolean;
	}
> = {
	waiting: {
		label: "Waiting",
		barWidth: "0%",
		barColor: "bg-muted-foreground/20",
		icon: IconClock,
		iconClass: "text-muted-foreground",
		animate: false,
	},
	fetching: {
		label: "Fetching",
		barWidth: "30%",
		barColor: "bg-blue-500",
		icon: IconLoader2,
		iconClass: "text-blue-500 animate-spin",
		animate: true,
	},
	checking: {
		label: "Checking",
		barWidth: "70%",
		barColor: "bg-amber-500",
		icon: IconLoader2,
		iconClass: "text-amber-500 animate-spin",
		animate: true,
	},
	complete: {
		label: "Done",
		barWidth: "100%",
		barColor: "bg-green-500",
		icon: IconCheck,
		iconClass: "text-green-500",
		animate: false,
	},
	skipped: {
		label: "Done (recent)",
		barWidth: "100%",
		barColor: "bg-green-500",
		icon: IconCheck,
		iconClass: "text-green-500",
		animate: false,
	},
	error: {
		label: "Error",
		barWidth: "100%",
		barColor: "bg-red-500",
		icon: IconAlertTriangle,
		iconClass: "text-red-500",
		animate: false,
	},
};

export function SyncRepoRow({ repo, innerRef }: SyncRepoRowProps) {
	const config = STATUS_CONFIG[repo.status];
	const Icon = config.icon;

	return (
		<div ref={innerRef} className="flex items-center gap-3 px-4 py-2">
			<Icon size={16} className={`shrink-0 ${config.iconClass}`} />

			<div className="min-w-0 flex-1">
				<div className="mb-1 flex items-center justify-between">
					<span className="truncate font-mono text-sm">{repo.name}</span>
					<span className="ml-2 shrink-0 text-xs text-muted-foreground">{config.label}</span>
				</div>

				<div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
					<div
						className={`h-full rounded-full transition-all duration-300 ease-out ${config.barColor} ${
							config.animate ? "animate-pulse" : ""
						}`}
						style={{ width: config.barWidth }}
					/>
				</div>

				{repo.errorMessage && (
					<p className="mt-1 truncate text-xs text-red-400">{repo.errorMessage}</p>
				)}
			</div>
		</div>
	);
}
