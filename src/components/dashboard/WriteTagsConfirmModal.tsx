import { IconCheck, IconTag, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";

export interface PendingTagWrite {
	repoPath: string;
	repoName: string;
	relPath: string;
	title: string;
	tags: string[];
}

interface WriteTagsConfirmModalProps {
	item: PendingTagWrite | null;
	busy: boolean;
	error: string | null;
	onConfirm: (tags: string[]) => void;
	onCancel: () => void;
}

export function WriteTagsConfirmModal({
	item,
	busy,
	error,
	onConfirm,
	onCancel,
}: WriteTagsConfirmModalProps) {
	const [rawInput, setRawInput] = useState("");

	useEffect(() => {
		if (item) setRawInput(item.tags.join(", "));
	}, [item]);

	if (!item) return null;

	const parsed = rawInput
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);

	return (
		<div
			data-rt-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
			style={{ background: "var(--scrim)" }}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="write-tags-confirm-title"
				className="w-full max-w-md rounded-2xl border border-[var(--line-2)] p-5"
				style={{ background: "var(--float)", boxShadow: "var(--depth-float)" }}
			>
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-center gap-2">
						<IconTag size={18} className="shrink-0 text-primary" />
						<h3 id="write-tags-confirm-title" className="text-sm font-semibold text-foreground">
							Write tags to local plan frontmatter?
						</h3>
					</div>
					<button
						type="button"
						disabled={busy}
						onClick={onCancel}
						className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
					>
						<IconX size={16} />
					</button>
				</div>

				<p className="mt-2 text-xs text-muted-foreground">
					Updates only the YAML frontmatter <code className="font-mono">tags:</code> line in{" "}
					<code className="font-mono">{item.relPath}</code> (preserving body, BOM, and line
					endings).
				</p>

				<label className="mt-3 block text-xs font-medium text-foreground">
					Tags (comma-separated)
					<input
						type="text"
						value={rawInput}
						onChange={(e) => setRawInput(e.target.value)}
						className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus:border-primary"
					/>
				</label>

				{error && (
					<div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
						{error}
					</div>
				)}

				<div className="mt-4 flex items-center justify-end gap-2">
					<button
						type="button"
						disabled={busy}
						onClick={onCancel}
						className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={busy || parsed.length === 0}
						onClick={() => onConfirm(parsed)}
						className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
					>
						<IconCheck size={14} />
						{busy ? "Writing..." : "Write tags to file"}
					</button>
				</div>
			</div>
		</div>
	);
}
