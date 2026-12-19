import { IconCheck, IconLoader2 } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { scanDirectory } from "@/db/schema";
import { setConfig } from "@/hooks/useConfig";
import { db } from "@/lib/drizzle-bridge";
import { syncScannerSetupConfig } from "@/lib/tauri";

interface StepDoneProps {
	directories: string[];
	excludedLocal: string[];
	excludedGithub: string[];
	onComplete: () => void;
}

export function StepDone({
	directories,
	excludedLocal,
	excludedGithub,
	onComplete,
}: StepDoneProps) {
	const [status, setStatus] = useState<"saving" | "done" | "error">("saving");
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	useEffect(() => {
		let timeoutId: ReturnType<typeof setTimeout>;

		async function finalize() {
			try {
				for (const dir of directories) {
					await db
						.insert(scanDirectory)
						.values({
							path: dir,
							addedAt: new Date().toISOString(),
						})
						.onConflictDoNothing({ target: scanDirectory.path });
				}
				await setConfig("excluded_repos", JSON.stringify([...excludedLocal, ...excludedGithub]));
				await setConfig("setup_complete", "true");
				try {
					await syncScannerSetupConfig({ scanRoots: directories });
				} catch {
					// Best-effort sync to CLI scanner config.json
				}
				setStatus("done");
				timeoutId = setTimeout(onComplete, 1000);
			} catch (err) {
				console.error("StepDone finalize failed:", err);
				setErrorMsg(err instanceof Error ? err.message : String(err));
				setStatus("error");
			}
		}
		finalize();

		return () => clearTimeout(timeoutId);
	}, [directories, excludedLocal, excludedGithub, onComplete]);

	return (
		<div className="flex flex-col items-center text-center">
			{status === "error" ? (
				<>
					<div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/20">
						<span className="text-2xl">!</span>
					</div>
					<h2 className="mb-2 text-xl font-bold">Setup failed</h2>
					<pre className="max-w-md rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
						{errorMsg}
					</pre>
				</>
			) : (
				<>
					<div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success/20">
						{status === "saving" ? (
							<IconLoader2 size={32} className="animate-spin text-success" />
						) : (
							<IconCheck size={32} className="text-success" />
						)}
					</div>
					<h2 className="mb-2 text-xl font-bold">You're all set!</h2>
					<p className="text-muted-foreground">
						{status === "saving" ? "Saving your preferences..." : "Scanning your repos now..."}
					</p>
				</>
			)}
		</div>
	);
}
