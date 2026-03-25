import { useCallback, useEffect, useState } from "react";
import { type GhStatus, checkGhStatus } from "@/lib/tauri";

export function useGitHub() {
	const [status, setStatus] = useState<GhStatus | null>(null);
	const [loading, setLoading] = useState(true);

	const refresh = useCallback(async () => {
		setLoading(true);
		try {
			const result = await checkGhStatus();
			setStatus(result);
		} catch {
			setStatus({ installed: false, authenticated: false, username: null });
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		refresh();
	}, [refresh]);

	return { status, loading, refresh };
}
