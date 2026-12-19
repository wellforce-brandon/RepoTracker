import { useCallback, useEffect, useState } from "react";
import { readLocalPlanFile } from "@/lib/tauri-cleanup";
import type { PlanFileContent } from "@/types/cleanup";

export function usePlanFileContent(
	open: boolean,
	planRootPath: string | null,
	relPath: string | null,
) {
	const [file, setFile] = useState<PlanFileContent | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const reload = useCallback(async () => {
		if (!planRootPath || !relPath) {
			setFile(null);
			setError("No local clone available to read this plan file.");
			return;
		}
		setLoading(true);
		setError(null);
		try {
			const res = await readLocalPlanFile(planRootPath, relPath);
			setFile(res);
		} catch (err) {
			setFile(null);
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLoading(false);
		}
	}, [planRootPath, relPath]);

	useEffect(() => {
		if (!open) return;
		void reload();
	}, [open, reload]);

	return { file, loading, error, reload };
}
