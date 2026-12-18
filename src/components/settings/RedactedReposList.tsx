import { IconEyeOff, IconPlus, IconX } from "@tabler/icons-react";
import { useState } from "react";

interface RedactedReposListProps {
	repos: string[];
	onToggle: (repoKey: string, redacted: boolean) => Promise<void>;
}

export function RedactedReposList({ repos, onToggle }: RedactedReposListProps) {
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);

	async function handleAdd() {
		const trimmed = input.trim();
		if (!trimmed || busy) return;
		setBusy(true);
		try {
			await onToggle(trimmed, true);
			setInput("");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="border-t border-border pt-4">
			<div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
				<IconEyeOff size={15} className="text-muted-foreground" />
				<span>Per-Repo Subject Redaction</span>
			</div>
			<p className="mb-2 text-xs text-muted-foreground">
				Omit commit and stash subjects for listed repositories (`host/owner/repo` or folder name).
			</p>

			<div className="mb-2 flex items-center gap-2">
				<input
					type="text"
					value={input}
					onChange={(e) => setInput(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							void handleAdd();
						}
					}}
					placeholder="github.com/org/private-repo or repo-name"
					className="flex-1 rounded-lg border border-border bg-card px-3 py-1.5 font-mono text-xs text-foreground outline-none focus:border-primary"
				/>
				<button
					type="button"
					disabled={!input.trim() || busy}
					onClick={() => {
						void handleAdd();
					}}
					className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
				>
					<IconPlus size={14} />
					Add
				</button>
			</div>

			{repos.length > 0 && (
				<div className="flex flex-wrap gap-1.5">
					{repos.map((entry) => (
						<span
							key={entry}
							className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-xs"
						>
							{entry}
							<button
								type="button"
								aria-label={`Remove ${entry} from redacted repos`}
								onClick={() => {
									void onToggle(entry, false);
								}}
								className="rounded p-0.5 text-muted-foreground hover:text-destructive"
							>
								<IconX size={12} />
							</button>
						</span>
					))}
				</div>
			)}
		</div>
	);
}
