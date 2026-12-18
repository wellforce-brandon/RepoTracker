import { useState } from "react";
import { cn } from "@/lib/cn";

export type FileListTone = "destructive" | "warning" | "muted";

interface PullSafetyFileListProps {
	title: string;
	files: string[];
	tone?: FileListTone;
	truncated?: boolean;
	defaultCollapsed?: boolean;
}

const DEFAULT_VISIBLE = 6;

const TONE_BOX: Record<FileListTone, string> = {
	destructive: "border-destructive/40 bg-destructive/10 text-destructive",
	warning: "border-warning/30 bg-warning/10 text-warning",
	muted: "border-border bg-card/60 text-foreground",
};

export function PullSafetyFileList({
	title,
	files,
	tone = "muted",
	truncated = false,
	defaultCollapsed = false,
}: PullSafetyFileListProps) {
	const [collapsed, setCollapsed] = useState(defaultCollapsed);
	const [showAll, setShowAll] = useState(false);

	if (files.length === 0) return null;

	const visible = showAll ? files : files.slice(0, DEFAULT_VISIBLE);
	const remaining = files.length - visible.length;

	return (
		<div className={cn("rounded border px-2.5 py-2 text-xs", TONE_BOX[tone])}>
			<div className="flex items-center justify-between gap-2">
				<span className="font-medium">
					{title} ({files.length}
					{truncated ? "+" : ""})
				</span>
				{defaultCollapsed && (
					<button
						type="button"
						onClick={() => setCollapsed((prev) => !prev)}
						className="text-[11px] underline opacity-85 hover:opacity-100"
					>
						{collapsed ? "Show" : "Hide"}
					</button>
				)}
			</div>

			{!collapsed && (
				<>
					<ul className="mt-1.5 space-y-0.5 font-mono text-[11px] text-foreground/90">
						{visible.map((file) => (
							<li key={file} className="truncate" title={file}>
								{file}
							</li>
						))}
					</ul>
					{files.length > DEFAULT_VISIBLE && (
						<button
							type="button"
							onClick={() => setShowAll((prev) => !prev)}
							className="mt-1 text-[11px] text-primary hover:underline"
						>
							{showAll ? "Show fewer files" : `Show ${remaining} more files`}
						</button>
					)}
					{truncated && (
						<div className="mt-1 text-[10px] text-muted-foreground">
							List capped at first 50 paths for full overlap accuracy check.
						</div>
					)}
				</>
			)}
		</div>
	);
}
