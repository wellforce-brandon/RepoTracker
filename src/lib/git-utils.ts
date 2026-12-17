export function normalizeGitUrl(url: string): string {
	return url
		.replace(/\.git$/, "")
		.replace(/^git@github\.com:/, "https://github.com/")
		.replace(/^ssh:\/\/git@github\.com\//, "https://github.com/")
		.toLowerCase();
}
