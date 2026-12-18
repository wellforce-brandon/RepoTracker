import { useEffect, useState } from "react";
import { getConfig } from "@/hooks/useConfig";
import { DEFAULT_HANDOFF_DIR, sanitizeHandoffDir } from "@/lib/repo-handoff";

export function useHandoffDir(overrideDir?: string): string {
	const [configured, setConfigured] = useState<string>(DEFAULT_HANDOFF_DIR);

	useEffect(() => {
		if (overrideDir) return;
		let active = true;
		getConfig("handoff_dir")
			.then((val) => {
				if (!active) return;
				setConfigured(sanitizeHandoffDir(val) ?? DEFAULT_HANDOFF_DIR);
			})
			.catch(() => {
				if (active) setConfigured(DEFAULT_HANDOFF_DIR);
			});
		return () => {
			active = false;
		};
	}, [overrideDir]);

	return (overrideDir ? sanitizeHandoffDir(overrideDir) : null) ?? configured;
}
