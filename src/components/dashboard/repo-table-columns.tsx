import {
	IconAlertTriangle,
	IconArchive,
	IconFileText,
	IconGitFork,
	IconMessageCircle,
} from "@tabler/icons-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { RepoRow } from "@/hooks/useRepos";
import { PinRepoButton } from "./PinRepoButton";
import { StatusBadge } from "./StatusBadge";

function timeAgo(dateStr: string | null): string {
	if (!dateStr) return "n/a";
	const date = new Date(dateStr);
	const now = new Date();
	const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

	if (seconds < 60) return "just now";
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	if (days < 30) return `${days}d ago`;
	const months = Math.floor(days / 30);
	return `${months}mo ago`;
}

export function buildRepoTableColumns(opts: {
	isPinned: (repo: RepoRow) => boolean;
	onTogglePin: (repo: RepoRow) => void;
}): ColumnDef<RepoRow>[] {
	return [
		{
			id: "pin",
			header: "",
			size: 36,
			enableSorting: false,
			cell: ({ row }) => (
				<PinRepoButton
					pinned={opts.isPinned(row.original)}
					repoName={row.original.name}
					onToggle={() => opts.onTogglePin(row.original)}
				/>
			),
		},
		{
			accessorKey: "name",
			header: "Name",
			size: 190,
			cell: ({ row }) => (
				<div className="flex items-center gap-1.5">
					<span className="font-medium">{row.original.name}</span>
					{row.original.probeError && (
						<span title={row.original.probeError} className="text-destructive">
							<IconAlertTriangle size={14} />
						</span>
					)}
				</div>
			),
		},
		{
			id: "notes",
			header: "",
			size: 32,
			enableSorting: false,
			cell: ({ row }) =>
				row.original.notes ? (
					<span title={row.original.notes.substring(0, 80)} className="text-muted-foreground">
						<IconMessageCircle size={14} />
					</span>
				) : null,
		},
		{
			accessorKey: "localPath",
			header: "Path",
			size: 230,
			cell: ({ row }) => (
				<span className="block max-w-[230px] truncate font-mono text-xs text-muted-foreground">
					{row.original.localPath ?? "GitHub only"}
				</span>
			),
		},
		{
			accessorKey: "currentBranch",
			header: "Branch",
			size: 120,
			cell: ({ row }) => (
				<span className="block max-w-[120px] truncate font-mono text-xs">
					{row.original.currentBranch ?? "n/a"}
				</span>
			),
		},
		{
			accessorKey: "syncStatus",
			header: "Status",
			size: 120,
			cell: ({ row }) => (
				<StatusBadge
					status={row.original.syncStatus}
					aheadCount={row.original.aheadCount}
					behindCount={row.original.behindCount}
				/>
			),
		},
		{
			id: "signals",
			header: "Signals",
			size: 150,
			enableSorting: false,
			cell: ({ row }) => {
				const wtCount = row.original.worktrees?.length ?? 0;
				const stashCount = row.original.stashes?.length ?? 0;
				const planCount = row.original.workingTree?.plan_files.length ?? 0;
				if (wtCount <= 1 && stashCount === 0 && planCount === 0) return null;
				return (
					<div className="flex flex-wrap items-center gap-1 text-[10px]">
						{wtCount > 1 && (
							<span
								className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-muted-foreground"
								title={`${wtCount} worktrees`}
							>
								<IconGitFork size={11} />
								{wtCount}
							</span>
						)}
						{stashCount > 0 && (
							<span
								className="inline-flex items-center gap-0.5 rounded bg-warning/15 px-1.5 py-0.5 text-warning"
								title={`${stashCount} stash(es)`}
							>
								<IconArchive size={11} />
								{stashCount}
							</span>
						)}
						{planCount > 0 && (
							<span
								className="inline-flex items-center gap-0.5 rounded bg-primary/15 px-1.5 py-0.5 text-primary"
								title={`${planCount} loose plan file(s)`}
							>
								<IconFileText size={11} />
								{planCount}
							</span>
						)}
					</div>
				);
			},
		},
		{
			id: "tags",
			header: "Tags",
			size: 130,
			enableSorting: false,
			cell: ({ row }) => {
				const tags = row.original.tags;
				if (!tags.length) return null;
				const visible = tags.slice(0, 3);
				const extra = tags.length - 3;
				return (
					<div className="flex items-center gap-1">
						{visible.map((t) => (
							<span
								key={t.id}
								className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium"
								style={{ backgroundColor: `${t.color}20`, color: t.color }}
							>
								{t.name}
							</span>
						))}
						{extra > 0 && <span className="text-[10px] text-muted-foreground">+{extra}</span>}
					</div>
				);
			},
		},
		{
			accessorKey: "lastCommitDate",
			header: "Last Commit",
			size: 110,
			cell: ({ row }) => (
				<span className="text-sm text-muted-foreground">
					{timeAgo(row.original.lastCommitDate)}
				</span>
			),
		},
		{
			accessorKey: "hasUncommitted",
			header: "Dirty",
			size: 56,
			cell: ({ row }) =>
				row.original.hasUncommitted ? (
					<span
						className="inline-block h-2.5 w-2.5 rounded-full bg-warning"
						title="Uncommitted changes"
					/>
				) : null,
		},
	];
}
