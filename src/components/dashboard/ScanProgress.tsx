import { IconGitBranch, IconLoader2 } from "@tabler/icons-react";
import type { ScanState } from "@/hooks/useScan";

interface ScanProgressProps {
	scan: ScanState;
}

export function ScanProgress({ scan }: ScanProgressProps) {
	return (
		<div className="flex h-screen flex-col items-center justify-center bg-background">
			<IconGitBranch size={48} className="mb-4 text-primary" />
			<h1 className="mb-2 text-xl font-bold">Scanning your repos...</h1>

			<div className="mb-4 flex items-center gap-2 text-muted-foreground">
				<IconLoader2 size={16} className="animate-spin" />
				<span className="text-sm">
					{scan.scannedCount} repo{scan.scannedCount === 1 ? "" : "s"} scanned
				</span>
			</div>

			<p
				className={`mb-2 h-5 w-96 truncate text-center font-mono text-xs text-muted-foreground ${
					scan.currentRepo ? "opacity-100" : "opacity-0"
				}`}
			>
				{scan.currentRepo || "\u00A0"}
			</p>

			<div
				className={`mt-4 h-10 rounded-lg border px-4 py-2 transition-opacity ${
					scan.errorCount > 0
						? "border-warning/30 bg-warning/10 opacity-100"
						: "border-transparent opacity-0"
				}`}
			>
				<span className="text-sm text-warning">
					{scan.errorCount} error{scan.errorCount === 1 ? "" : "s"} during scan
				</span>
			</div>
		</div>
	);
}
