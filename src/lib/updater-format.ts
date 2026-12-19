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
}): boolean {
	if (!args.enforceAutoUpdate || args.isBusy) return false;
	if (args.status !== "available") return false;
	if (!args.availableVersion || args.availableVersion.trim().length === 0) return false;
	return args.availableVersion !== args.attemptedVersion;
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
