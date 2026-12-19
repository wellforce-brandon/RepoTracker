export const DEFAULT_RESTART_COUNTDOWN_SECS = 10;

export const RESTART_DELAY_OPTIONS = [
	{ label: "Delay 5m", seconds: 5 * 60 },
	{ label: "Delay 15m", seconds: 15 * 60 },
] as const;

export function formatByteCount(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	if (bytes < 1024) return `${Math.round(bytes)} B`;
	const kb = bytes / 1024;
	if (kb < 1024) return `${kb.toFixed(1)} KB`;
	const mb = kb / 1024;
	return `${mb.toFixed(1)} MB`;
}

export function computeProgressPercent(downloaded: number, total: number | null): number | null {
	if (total === null || !Number.isFinite(total) || total <= 0) return null;
	if (!Number.isFinite(downloaded) || downloaded <= 0) return 0;
	return Math.max(0, Math.min(100, Math.round((downloaded / total) * 100)));
}

export function shouldAutoInstallUpdate(args: {
	enforceAutoUpdate: boolean;
	status: string;
	availableVersion: string | null;
	attemptedVersion: string | null;
	isBusy: boolean;
	hasPendingRestart?: boolean;
}): boolean {
	if (!args.enforceAutoUpdate || args.isBusy || args.hasPendingRestart) return false;
	if (args.status !== "available") return false;
	if (!args.availableVersion || args.availableVersion.trim().length === 0) return false;
	return args.availableVersion !== args.attemptedVersion;
}

export function formatDelayRemaining(delayedUntilMs: number, nowMs = Date.now()): string {
	const remainingSecs = Math.ceil((delayedUntilMs - nowMs) / 1000);
	if (!Number.isFinite(remainingSecs) || remainingSecs <= 0) return "moments";
	if (remainingSecs < 60) return `${remainingSecs}s`;
	const mins = Math.floor(remainingSecs / 60);
	const secs = remainingSecs % 60;
	if (secs === 0) return `${mins}m`;
	return `${mins}m ${secs}s`;
}

export function describeRestartSource(source: "auto" | "remote" | "manual"): string {
	switch (source) {
		case "auto":
			return "Enforce Auto-Update";
		case "remote":
			return "Remote update request";
		case "manual":
			return "Manual update";
	}
}

export function friendlyUpdaterError(err: unknown): string {
	const raw = err instanceof Error ? err.message : String(err);
	const lower = raw.toLowerCase();
	if (
		lower.includes("valid release json") ||
		lower.includes("status 404") ||
		lower.includes("not found")
	) {
		return "No published update manifest found yet on GitHub Releases.";
	}
	if (
		lower.includes("dns") ||
		lower.includes("network") ||
		lower.includes("timed out") ||
		lower.includes("connect")
	) {
		return `Could not reach update server: ${raw}`;
	}
	return raw;
}
