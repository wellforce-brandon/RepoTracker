import { IconAlertTriangle, IconBuilding, IconCheck, IconLock } from "@tabler/icons-react";
import type { PrepRepoQueueItem } from "@/hooks/usePrepWizard";
import { cn } from "@/lib/cn";

const STATE_BADGE: Record<string, { label: string; className: string }> = {
	done_verified: { label: "Done", className: "bg-success/15 text-success" },
	local_only: { label: "Local-only", className: "bg-primary/15 text-primary" },
	handoff_sent: { label: "Sent", className: "bg-warning/20 text-warning" },
	agent_says_done: { label: "Verify scan", className: "bg-warning/20 text-warning" },
	upgrade_available: { label: "Upgrade", className: "bg-warning/20 text-warning" },
	skipped: { label: "Skipped", className: "bg-muted text-muted-foreground" },
	not_started: { label: "Pending", className: "bg-muted text-muted-foreground" },
};

interface PrepRepoSidebarProps {
	queue: PrepRepoQueueItem[];
	selectedKey: string | null;
	onSelect: (repoKey: string) => void;
}

export function PrepRepoSidebar({ queue, selectedKey, onSelect }: PrepRepoSidebarProps) {
	const doneCount = queue.filter(
		(q) => q.prepState === "done_verified" || q.prepState === "local_only",
	).length;

	return (
		<div className="flex w-64 shrink-0 flex-col border-r border-border bg-muted/20">
			<div className="border-b border-border px-3 py-2 text-[11px] font-medium text-muted-foreground">
				Repositories ({doneCount}/{queue.length} ready)
			</div>
			<div className="flex-1 divide-y divide-border/60 overflow-auto">
				{queue.map((item) => {
					const isSelected = item.repo.repo_key === selectedKey;
					const badge = STATE_BADGE[item.prepState] ?? {
						label: "Pending",
						className: "bg-muted text-muted-foreground",
					};
					return (
						<button
							key={item.repo.repo_key}
							type="button"
							onClick={() => onSelect(item.repo.repo_key)}
							className={cn(
								"flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
								isSelected ? "bg-primary/10 text-foreground" : "hover:bg-muted/60",
							)}
						>
							<div className="min-w-0">
								<div className="flex items-center gap-1 truncate font-medium">
									{item.prepState === "done_verified" && (
										<IconCheck size={12} className="shrink-0 text-success" />
									)}
									{item.prepState === "local_only" && (
										<IconLock size={12} className="shrink-0 text-primary" />
									)}
									{item.isSharedOrg && (
										<IconBuilding
											size={12}
											className="shrink-0 text-warning"
											title="Shared org repo (PR mode)"
										/>
									)}
									{item.dirty && (
										<IconAlertTriangle
											size={12}
											className="shrink-0 text-destructive"
											title="Dirty working tree or detached HEAD"
										/>
									)}
									<span className="truncate">{item.repo.name}</span>
								</div>
								<div className="truncate font-mono text-[10px] text-muted-foreground">
									{item.tier === 0 ? "Personal" : item.tier === 1 ? "Shared org" : "Dirty / held"}
								</div>
							</div>
							<span
								className={cn(
									"shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium",
									badge.className,
								)}
							>
								{badge.label}
							</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}
