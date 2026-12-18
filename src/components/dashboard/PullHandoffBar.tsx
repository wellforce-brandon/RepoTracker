import { IconCheck, IconChevronDown, IconChevronUp, IconSparkles } from "@tabler/icons-react";
import { useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { buildRepoHandoffMarkdown } from "@/lib/repo-handoff";

interface PullHandoffBarProps {
	repo: RepoRow;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	compact?: boolean;
}

export function PullHandoffBar({
	repo,
	machineId,
	machineName,
	machineOs,
	compact = false,
}: PullHandoffBarProps) {
	const [copied, setCopied] = useState(false);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [copyError, setCopyError] = useState<string | null>(null);

	async function handleCopy(event: React.MouseEvent<HTMLButtonElement>) {
		event.stopPropagation();
		setCopyError(null);
		const markdown = buildRepoHandoffMarkdown({ repo, machineId, machineName, machineOs });
		try {
			await navigator.clipboard.writeText(markdown);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2500);
		} catch (err) {
			setCopyError(err instanceof Error ? err.message : String(err));
		}
	}

	if (compact) {
		return (
			<div className="flex shrink-0 flex-col items-end gap-1">
				<button
					type="button"
					onClick={(e) => {
						void handleCopy(e);
					}}
					title="Copy deterministic AI resolution handoff template to clipboard"
					className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
				>
					{copied ? <IconCheck size={12} /> : <IconSparkles size={12} />}
					{copied ? "Copied!" : "AI handoff to resolve"}
				</button>
				{copyError && <span className="text-[10px] text-destructive">Copy failed</span>}
			</div>
		);
	}

	const previewMarkdown = previewOpen
		? buildRepoHandoffMarkdown({ repo, machineId, machineName, machineOs })
		: null;

	return (
		<div className="space-y-2 border-t border-border/60 pt-2.5">
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onClick={(e) => {
						void handleCopy(e);
					}}
					className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
				>
					{copied ? <IconCheck size={14} /> : <IconSparkles size={14} />}
					{copied ? "Copied to clipboard!" : "AI handoff to resolve"}
				</button>
				<button
					type="button"
					onClick={() => setPreviewOpen((prev) => !prev)}
					className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
				>
					{previewOpen ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
					{previewOpen ? "Hide preview" : "Preview"}
				</button>
			</div>

			{copyError && (
				<div className="text-[11px] text-destructive">Failed to copy handoff: {copyError}</div>
			)}

			{previewMarkdown && (
				<pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-border bg-background/80 p-2.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
					{previewMarkdown}
				</pre>
			)}
		</div>
	);
}
