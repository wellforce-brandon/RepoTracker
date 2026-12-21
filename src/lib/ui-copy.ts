import type { ExperienceMode } from "@/hooks/useExperienceMode";
import type { SyncStatus } from "@/hooks/useRepos";
import type { PlanStatus } from "@/types/cleanup";
import type { PullReviewBucket } from "@/types/pull-review";

export type WorkspaceId =
	| "home"
	| "dashboard"
	| "pull-review"
	| "plans"
	| "radar"
	| "machines"
	| "settings";

export interface WorkspaceCopyEntry {
	tabLabel: string;
	title: string;
	subtitle: string;
	helpTitle: string;
	helpBody: string;
	helpBullets: readonly string[];
}

export const WORKSPACE_COPY: Record<ExperienceMode, Record<WorkspaceId, WorkspaceCopyEntry>> = {
	everyday: {
		home: {
			tabLabel: "Home",
			title: "Today at a Glance",
			subtitle:
				"See what is ready to update, which plans need a check, and how your computers look.",
			helpTitle: "How RepoTracker works",
			helpBody:
				"RepoTracker scans your local project folders in read-only mode and summarizes what changed without touching your files until you ask it to.",
			helpBullets: [
				"Scanning only reads folder status and never edits your code.",
				"Updates are checked for safety before downloading anything.",
				"Switch between Everyday and Advanced mode anytime from the top bar.",
			],
		},
		dashboard: {
			tabLabel: "Projects",
			title: "Projects",
			subtitle:
				"Browse all your project folders, see which ones have updates or unsaved edits, and open details.",
			helpTitle: "Understanding project statuses",
			helpBody:
				"Each project shows whether your folder matches GitHub, has new updates ready to download, or has local edits you have not saved yet.",
			helpBullets: [
				"Up to Date: Your folder matches GitHub.",
				"Updates Ready: Newer changes are waiting online to be downloaded.",
				"Unsaved Edits: You have local changes on this computer that are not committed yet.",
			],
		},
		"pull-review": {
			tabLabel: "Updates",
			title: "Project Updates",
			subtitle:
				"Download newer changes safely. Projects are sorted by whether updating is automatic or needs care.",
			helpTitle: "How safe updates work",
			helpBody:
				"Before downloading updates, RepoTracker checks whether your local edits overlap with incoming changes so your work is never overwritten.",
			helpBullets: [
				"Safe to Update: Clean folder, updates download cleanly with no edits touched.",
				"Save Local Edits First: Local edits do not overlap incoming files; they can be set aside temporarily and restored.",
				"Has Conflicts: Local edits touch the same files as incoming updates; review before updating.",
			],
		},
		plans: {
			tabLabel: "Plans",
			title: "Project Plans",
			subtitle: "Track task checklists and project roadmaps stored inside your project folders.",
			helpTitle: "Local vs. other-computer plans",
			helpBody:
				"Plans are Markdown files in your projects. Plans on this computer can be marked Done, Paused, or Replaced directly; plans on other computers open as read-only copies.",
			helpBullets: [
				"Active: Plans with open checklist items or active status.",
				"Needs Check: Plans that may be finished, outdated, or missing topic labels.",
				"More Filters reveals advanced views like Triage, Overlaps, and topic tags.",
			],
		},
		radar: {
			tabLabel: "Attention",
			title: "Needs Attention",
			subtitle:
				"Important reminders across your computers, like work not backed up or waiting pull requests.",
			helpTitle: "What shows up in Attention",
			helpBody:
				"Attention collects items that could cause lost work or surprises across computers. You can click any item to open that project, or snooze reminders you do not need right now.",
			helpBullets: [
				"Not Backed Up: Commits saved on one computer that have not been pushed to GitHub.",
				"Unsaved Edits on Main: Local edits sitting directly on the main branch.",
				"Snoozing hides a reminder temporarily without changing any files.",
			],
		},
		machines: {
			tabLabel: "Computers",
			title: "Connected Computers",
			subtitle:
				"See which computers are syncing with RepoTracker and run safe remote checks when needed.",
			helpTitle: "Managing connected computers",
			helpBody:
				"Each paired computer reports its project status automatically. You can inspect its projects or send safe remote commands when that computer is online.",
			helpBullets: [
				"Online: The computer is actively checking in and ready for remote checks.",
				"Needs Update: The computer has not synced recently or has an app update available.",
				"Pairing and access controls stay under Manage Computers and Settings.",
			],
		},
		settings: {
			tabLabel: "Settings",
			title: "Settings",
			subtitle:
				"Adjust Everyday vs. Advanced mode, theme, project folders, and developer connections.",
			helpTitle: "Everyday vs. Advanced Settings",
			helpBody:
				"Common preferences stay at the top. Developer tools like Cloud Sync Worker, Auto-Fetch rules, AI Launcher, and MCP Tokens live under Advanced & Developer.",
			helpBullets: [
				"All settings are stored locally on this computer.",
				"Switching to Advanced mode expands all developer sections directly.",
			],
		},
	},
	advanced: {
		home: {
			tabLabel: "Home",
			title: "Overview",
			subtitle: "Cross-machine summary of safe pulls, open plans, radar alerts, and paired agents.",
			helpTitle: "Overview workspace",
			helpBody:
				"Aggregates counts from local snapshots and Worker sync state across all paired machines. Click any card to jump directly into the corresponding workspace.",
			helpBullets: [
				"Scanning is read-only unless you explicitly run a pull or write frontmatter.",
				"Switch startup view anytime under Settings > Appearance & Mode.",
			],
		},
		dashboard: {
			tabLabel: "Repos",
			title: "Repositories",
			subtitle:
				"Inspect local and remote git repos, branch divergence, working trees, worktrees, and stashes.",
			helpTitle: "Repository workspace",
			helpBody:
				"Displays local SQLite + git snapshot state alongside paired machine snapshots from the Worker or SSH fallback.",
			helpBullets: [
				"Use the left contextual slice rail to filter by ahead/behind, dirty tree, pinned, or cross-machine diff.",
				"Press P to toggle the docked inspector panel and [ to toggle the sidebar.",
			],
		},
		"pull-review": {
			tabLabel: "Pull Review",
			title: "Pull Review",
			subtitle:
				"Review behind repositories grouped by pull safety verdict (safe_fast_forward, needs_stash, blocked, diverged).",
			helpTitle: "Pull safety verdicts",
			helpBody:
				"Every behind repository is evaluated via read-only git checks before allowing ff-only pull, stash-pull-pop, or remote agent job enqueue.",
			helpBullets: [
				"safe_fast_forward: Clean tree on default branch, strictly behind origin.",
				"needs_stash_non_overlapping: Dirty files do not intersect incoming commit diff.",
				"blocked_collision / blocked_conflict: Overlapping dirty paths or conflict detected.",
			],
		},
		plans: {
			tabLabel: "Plans",
			title: "Plans",
			subtitle:
				"Cross-machine Markdown plans with status inference, triage queue, overlap analysis, and taxonomy.",
			helpTitle: "Plan tracking & frontmatter",
			helpBody:
				"Parses Markdown plans and handoffs across machines. Status actions write YAML frontmatter locally; remote plans can be fetched read-only or saved locally.",
			helpBullets: [
				"Triage queue highlights plans without explicit YAML frontmatter status.",
				"Overlaps detects plans across repos sharing similar topic tags.",
			],
		},
		radar: {
			tabLabel: "Radar",
			title: "Radar",
			subtitle:
				"Cross-machine attention engine tracking unpushed commits, dirty defaults, old stashes, idle worktrees, and waiting PRs.",
			helpTitle: "Attention radar",
			helpBody:
				"Computed from synced machine snapshots and GitHub App PR metadata. Snooze suppresses items per key for 7, 30, or 90 days.",
			helpBullets: [
				"Click any alert to jump straight to that repo and machine.",
				"Changes since last visit highlight new and resolved alerts automatically.",
			],
		},
		machines: {
			tabLabel: "Machines",
			title: "Machines",
			subtitle:
				"Paired RepoTracker agents, heartbeat health, enrollment codes, token revocation, and remote jobs.",
			helpTitle: "Paired machines & remote agent",
			helpBody:
				"Lists all machines registered with your Cloudflare Worker. Trigger remote rescans, safe pulls, app self-updates, or revoke/remove credentials.",
			helpBullets: [
				"Remote actions only run on machines with allow_remote_actions enabled.",
				"Revoking tokens immediately invalidates that machine's Worker credentials.",
			],
		},
		settings: {
			tabLabel: "Settings",
			title: "Settings",
			subtitle:
				"Configure appearance, experience mode, scan directories, Worker sync, auto-fetch, AI launcher, and MCP tokens.",
			helpTitle: "Configuration storage",
			helpBody:
				"Preferences persist in local SQLite app_config and native Worker config files. Sensitive tokens are stored in the OS credential store where supported.",
			helpBullets: ["All 9 configuration sections are directly accessible in Advanced mode."],
		},
	},
};

export function getWorkspaceCopy(workspace: WorkspaceId, mode: ExperienceMode): WorkspaceCopyEntry {
	return WORKSPACE_COPY[mode][workspace];
}

export interface SyncStatusCopy {
	label: string;
	description: string;
	technicalLabel: string;
}

export function getSyncStatusCopy(
	status: SyncStatus,
	aheadCount: number,
	behindCount: number,
	mode: ExperienceMode,
): SyncStatusCopy {
	const ahead = Math.max(0, aheadCount);
	const behind = Math.max(0, behindCount);

	switch (status) {
		case "synced":
			return {
				label: mode === "everyday" ? "Up to Date" : "Synced",
				description: "This folder matches GitHub with no pending updates.",
				technicalLabel: "Synced with upstream",
			};
		case "ahead":
			return {
				label:
					mode === "everyday"
						? ahead > 0
							? `${ahead} not backed up`
							: "Not backed up"
						: ahead > 0
							? `${ahead} ahead`
							: "Ahead",
				description:
					ahead > 0
						? `${ahead} saved ${ahead === 1 ? "change" : "changes"} on this computer not pushed to GitHub yet.`
						: "Local commits have not been pushed to GitHub yet.",
				technicalLabel: ahead > 0 ? `${ahead} commits ahead of upstream` : "Ahead of upstream",
			};
		case "behind":
			return {
				label:
					mode === "everyday"
						? behind > 0
							? `${behind} ${behind === 1 ? "update" : "updates"} ready`
							: "Updates ready"
						: behind > 0
							? `${behind} behind`
							: "Behind",
				description:
					behind > 0
						? `${behind} newer ${behind === 1 ? "change is" : "changes are"} waiting on GitHub to download.`
						: "Newer changes are available on GitHub.",
				technicalLabel: behind > 0 ? `${behind} commits behind upstream` : "Behind upstream",
			};
		case "diverged":
			return {
				label: mode === "everyday" ? "Needs Merge" : "Diverged",
				description:
					"Both this computer and GitHub have different changes that need to be combined.",
				technicalLabel: "Diverged from upstream",
			};
		case "local_only":
			return {
				label: mode === "everyday" ? "On This PC Only" : "Local only",
				description: "This project folder is not linked to a GitHub repository.",
				technicalLabel: "Local repository without remote",
			};
		case "remote_only":
			return {
				label: mode === "everyday" ? "Online Only" : "GitHub only",
				description: "This project exists on GitHub and is not downloaded to this computer yet.",
				technicalLabel: "Remote repository not cloned locally",
			};
		case "unknown":
			return {
				label: mode === "everyday" ? "Needs Check" : "Unknown",
				description: "RepoTracker could not determine sync status during the last scan.",
				technicalLabel: "Unknown sync status",
			};
	}
}

export interface PullBucketCopy {
	label: string;
	shortLabel: string;
	description: string;
	technicalLabel: string;
}

export function getPullBucketCopy(bucket: PullReviewBucket, mode: ExperienceMode): PullBucketCopy {
	switch (bucket) {
		case "safe_fast_forward":
			return {
				label: mode === "everyday" ? "Safe to Update" : "Safe to Fast-Forward",
				shortLabel: mode === "everyday" ? "Safe" : "Safe FF",
				description:
					"Clean project folder. Downloads the latest updates directly without touching local edits.",
				technicalLabel: "safe_fast_forward (ff-only)",
			};
		case "needs_stash":
			return {
				label: mode === "everyday" ? "Save Local Edits First" : "Needs Safety Stash",
				shortLabel: mode === "everyday" ? "Save Edits" : "Needs Stash",
				description:
					"You have local edits in different files. RepoTracker can safely tuck them aside, update, and put them back.",
				technicalLabel: "needs_stash (stash-pull-pop)",
			};
		case "blocked":
			return {
				label: mode === "everyday" ? "Has Conflicts" : "Blocked (Collision / Conflict)",
				shortLabel: mode === "everyday" ? "Conflicts" : "Blocked",
				description:
					"Your local edits touch the same files as incoming updates. Review before updating so nothing is overwritten.",
				technicalLabel: "blocked (collision / conflict)",
			};
		case "diverged_or_branch":
			return {
				label: mode === "everyday" ? "Different Branch or Out of Sync" : "Diverged / Other Branch",
				shortLabel: mode === "everyday" ? "Other Branch" : "Diverged / Branch",
				description:
					"This folder is on another branch or has local commits not yet backed up. Automatic update is paused.",
				technicalLabel: "diverged_or_branch",
			};
	}
}

export interface AttentionKindCopy {
	label: string;
	description: string;
	technicalLabel: string;
}

const ATTENTION_KIND_MAP: Record<
	string,
	{ everyday: string; advanced: string; description: string }
> = {
	unpushed_work: {
		everyday: "Not Backed Up",
		advanced: "Unpushed",
		description: "Saved commits on a computer have not been pushed to GitHub yet.",
	},
	dirty_default_branch: {
		everyday: "Unsaved Edits on Main",
		advanced: "Dirty default",
		description: "Uncommitted local edits are sitting on the main project branch.",
	},
	old_stash: {
		everyday: "Old Saved Edits",
		advanced: "Old stash",
		description: "Temporarily stashed edits have been sitting untouched for a while.",
	},
	idle_worktree: {
		everyday: "Unused Extra Folder",
		advanced: "Idle worktree",
		description: "An extra git worktree folder has not been used recently.",
	},
	far_behind: {
		everyday: "Many Updates Waiting",
		advanced: "Far behind",
		description: "This folder is several updates behind GitHub.",
	},
	loose_plan_files: {
		everyday: "Uncommitted Plan File",
		advanced: "Plan files",
		description: "A Markdown plan file has unsaved changes on disk.",
	},
	pr_waiting: {
		everyday: "Pull Request Waiting",
		advanced: "PR waiting",
		description: "An open GitHub Pull Request is waiting for review or merge.",
	},
	stale_machine: {
		everyday: "Computer Not Seen Recently",
		advanced: "Stale machine",
		description: "A paired computer has not sent a recent status update.",
	},
	github_sync_missing: {
		everyday: "GitHub Sync Disconnected",
		advanced: "GitHub App",
		description: "GitHub integration needs attention to keep pull request data current.",
	},
};

export function getAttentionKindCopy(kind: string, mode: ExperienceMode): AttentionKindCopy {
	const entry = ATTENTION_KIND_MAP[kind];
	if (!entry) {
		return {
			label: kind,
			description: "Attention item reported by RepoTracker.",
			technicalLabel: kind,
		};
	}
	return {
		label: mode === "everyday" ? entry.everyday : entry.advanced,
		description: entry.description,
		technicalLabel: entry.advanced,
	};
}

export interface PlanStatusCopy {
	label: string;
	detail: string;
	tooltip: string;
}

const PLAN_STATUS_LABELS: Record<PlanStatus, { everyday: string; advanced: string }> = {
	active: { everyday: "Active", advanced: "active" },
	done: { everyday: "Done", advanced: "done" },
	dropped: { everyday: "Dropped", advanced: "dropped" },
	parked: { everyday: "Paused", advanced: "parked" },
	superseded: { everyday: "Replaced", advanced: "superseded" },
	stale: { everyday: "Needs Check", advanced: "stale" },
	reference: { everyday: "Reference", advanced: "reference" },
	unknown: { everyday: "Needs Status", advanced: "unknown" },
};

function describePlanSourceEveryday(source: string): string {
	switch (source) {
		case "frontmatter":
			return "saved in file";
		case "status_line":
			return "from status line";
		case "checkboxes":
			return "auto-detected from checklist";
		case "age":
			return "based on last edit date";
		case "path":
			return "detected from folder";
		default:
			return "auto-detected";
	}
}

export function getPlanStatusCopy(
	status: PlanStatus,
	source: string,
	confidence: number,
	mode: ExperienceMode,
): PlanStatusCopy {
	const base = PLAN_STATUS_LABELS[status] ?? { everyday: status, advanced: status };
	const pct = Math.round(confidence * 100);
	const advancedDetail = `${source}, ${pct}%`;
	const everydayDetail = describePlanSourceEveryday(source);

	if (mode === "everyday") {
		return {
			label: base.everyday,
			detail: everydayDetail,
			tooltip: `${base.everyday} (${everydayDetail}; technical: ${base.advanced}, ${advancedDetail})`,
		};
	}
	return {
		label: base.advanced,
		detail: advancedDetail,
		tooltip: `${base.advanced} (${advancedDetail})`,
	};
}

export interface ChromeCopy {
	sidebarToggleLabel: string;
	sidebarCollapseAria: string;
	sidebarExpandAria: string;
	detailsToggleLabel: string;
	detailsToggleTooltip: string;
	modeToggleLabel: string;
	modeToggleTooltip: string;
}

export function getChromeCopy(mode: ExperienceMode): ChromeCopy {
	if (mode === "everyday") {
		return {
			sidebarToggleLabel: "Show or hide sidebar ([)",
			sidebarCollapseAria: "Hide sidebar",
			sidebarExpandAria: "Show sidebar",
			detailsToggleLabel: "Details",
			detailsToggleTooltip: "Show or hide details panel (P)",
			modeToggleLabel: "Everyday",
			modeToggleTooltip:
				"Everyday Mode: plain-English labels and tidy filters. Click to switch to Advanced Mode for raw git details and all developer tools.",
		};
	}
	return {
		sidebarToggleLabel: "Toggle contextual sidebar ([)",
		sidebarCollapseAria: "Collapse sidebar",
		sidebarExpandAria: "Expand sidebar",
		detailsToggleLabel: "Inspector",
		detailsToggleTooltip: "Toggle docked inspector panel (P)",
		modeToggleLabel: "Advanced",
		modeToggleTooltip:
			"Advanced Mode: full git verdicts, parser confidence, and all developer tools visible. Click to switch to Everyday Mode.",
	};
}
