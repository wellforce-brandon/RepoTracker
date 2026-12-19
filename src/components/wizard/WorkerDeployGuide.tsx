import { IconCheck, IconCopy, IconKey } from "@tabler/icons-react";
import { useState } from "react";

interface WorkerDeployGuideProps {
	onReadyToPair: () => void;
}

const SETUP_CMD = "pnpm --dir worker run setup -- --apply";

export function WorkerDeployGuide({ onReadyToPair }: WorkerDeployGuideProps) {
	const [copiedCmd, setCopiedCmd] = useState(false);

	function handleCopy() {
		void navigator.clipboard?.writeText(SETUP_CMD).then(() => {
			setCopiedCmd(true);
			window.setTimeout(() => setCopiedCmd(false), 1500);
		});
	}

	return (
		<div className="mb-5 space-y-3 rounded-lg border border-border bg-card p-4 text-xs">
			<p className="text-muted-foreground">
				Deploy a free personal Cloudflare Worker + D1 database in one command. It creates your
				database, runs migrations, deploys the Worker, and prints a one-time admin pairing code.
			</p>
			<ol className="list-inside list-decimal space-y-1.5 text-muted-foreground">
				<li>
					Sign in to Cloudflare with{" "}
					<code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
						npx wrangler login
					</code>
				</li>
				<li>Run the bootstrap script from the RepoTracker repository folder:</li>
			</ol>
			<div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2">
				<code className="overflow-x-auto font-mono text-[11px] text-foreground">{SETUP_CMD}</code>
				<button
					type="button"
					onClick={handleCopy}
					className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-card px-2 py-1 text-[11px] hover:bg-muted"
				>
					{copiedCmd ? <IconCheck size={12} /> : <IconCopy size={12} />}
					{copiedCmd ? "Copied" : "Copy"}
				</button>
			</div>
			<p className="text-[11px] text-muted-foreground">
				The first machine you pair automatically receives admin rights so you can generate pairing
				codes for additional machines from the Machines tab.
			</p>
			<button
				type="button"
				onClick={onReadyToPair}
				className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
			>
				<IconKey size={14} />I have my Worker URL &amp; Code
			</button>
		</div>
	);
}
