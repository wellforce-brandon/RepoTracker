export function normalizeGitUrl(url: string): string {
	return url
		.trim()
		.replace(/\/+$/, "")
		.replace(/\.git$/i, "")
		.replace(/\/+$/, "")
		.replace(/^git@github\.com:/i, "https://github.com/")
		.replace(/^ssh:\/\/git@github\.com\//i, "https://github.com/")
		.toLowerCase();
}
