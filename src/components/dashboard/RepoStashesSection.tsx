import { IconArchive } from "@tabler/icons-react";
import type { StashEntry } from "@/types/snapshot";

interface RepoStashesSectionProps {
	stashes: StashEntry[];
}

function formatStashAge(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	const diffSeconds = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
	const days = Math.floor(diffSeconds / 86400);
	if (days >= 1) return `${days}d ago`;
	const hours = Math.floor(diffSeconds / 3600);
	if (hours >= 1) return `${hours}h ago`;
	const minutes = Math.floor(diffSeconds / 60);
	return `${minutes}m ago`;
}

export function RepoStashesSection({ stashes }: RepoStashesSectionProps) {
	if (stashes.length === 0) return null;

	return (
		<div>
			<span className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
				<IconArchive size={14} />
				Stashes ({stashes.length})
			</span>

			<div className="space-y-1.5">
				{stashes.map((stash) => (
					<div
						key={stash.ref_name}
						className="rounded border border-border bg-card/60 px-2.5 py-1.5 text-xs"
					>
						<div className="flex items-center justify-between gap-2">
							<span className="font-mono font-medium">{stash.ref_name}</span>
							<div className="flex items-center gap-1.5">
								{stash.branch && (
									<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
										{stash.branch}
									</span>
								)}
								<span className="text-[11px] text-muted-foreground">
									{formatStashAge(stash.created_at)}
								</span>
							</div>
						</div>
						<p className="mt-0.5 truncate text-[11px] text-muted-foreground">
							{stash.subject ?? "(subject redacted)"}
						</p>
					</div>
				))}
			</div>
		</div>
	);
}
