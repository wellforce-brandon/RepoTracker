import {
	IconAlertCircle,
	IconAlertTriangle,
	IconBellOff,
	IconBellRinging,
	IconInfoCircle,
} from "@tabler/icons-react";
import { useState } from "react";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { cn } from "@/lib/cn";
import { getAttentionKindCopy } from "@/lib/ui-copy";
import { formatAgeDuration, type WorkerAttentionItem } from "@/types/worker";

export const RADAR_KIND_LABELS: Record<string, string> = {
	unpushed_work: "Unpushed",
	dirty_default_branch: "Dirty default",
	old_stash: "Old stash",
	idle_worktree: "Idle worktree",
	far_behind: "Far behind",
	loose_plan_files: "Plan files",
	pr_waiting: "PR waiting",
	stale_machine: "Stale machine",
	github_sync_missing: "GitHub App",
};

function severityBadge(severity: number) {
	if (severity >= 3) {
		return { label: "High", cls: "bg-destructive/20 text-destructive", Icon: IconAlertCircle };
	}
	if (severity === 2) {
		return { label: "Medium", cls: "bg-warning/20 text-warning", Icon: IconAlertTriangle };
	}
	return { label: "Low", cls: "bg-muted text-muted-foreground", Icon: IconInfoCircle };
}

interface RadarItemRowProps {
	item: WorkerAttentionItem;
	busy: boolean;
	onSelect: (item: WorkerAttentionItem) => void;
	onSnooze: (itemKey: string, days: number, reason: string) => Promise<void>;
	onUnsnooze: (itemKey: string) => Promise<void>;
}

export function RadarItemRow({ item, busy, onSelect, onSnooze, onUnsnooze }: RadarItemRowProps) {
	const { mode } = useExperienceMode();
	const [editing, setEditing] = useState(false);
	const [days, setDays] = useState(30);
	const [reason, setReason] = useState("");

	const badge = severityBadge(item.severity);
	const kindCopy = getAttentionKindCopy(item.kind, mode);
	const Icon = badge.Icon;
	const isSnoozed = Boolean(item.snoozed_until);

	return (
		<div className="px-4 py-2.5">
			<div className="flex items-start justify-between gap-3">
				<button
					type="button"
					onClick={() => onSelect(item)}
					className="min-w-0 flex-1 space-y-0.5 text-left"
				>
					<div className="flex flex-wrap items-center gap-2">
						<span
							className={cn(
								"inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium",
								badge.cls,
							)}
						>
							<Icon size={12} />
							{badge.label}
						</span>
						<span
							title={kindCopy.description}
							className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
						>
							{kindCopy.label}
						</span>
						<span className="truncate font-mono text-xs font-medium text-foreground hover:underline">
							{item.repo_key}
						</span>
						{isSnoozed && (
							<span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
								snoozed{item.snooze_reason ? `: ${item.snooze_reason}` : ""}
							</span>
						)}
					</div>
					<p className="text-xs text-muted-foreground">{item.reason}</p>
				</button>

				<div className="flex shrink-0 items-center gap-2">
					<span className="font-mono text-xs text-muted-foreground">
						{formatAgeDuration(item.age_secs)}
					</span>
					{isSnoozed ? (
						<button
							type="button"
							disabled={busy}
							onClick={() => {
								void onUnsnooze(item.item_key);
							}}
							className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-primary hover:bg-muted disabled:opacity-50"
						>
							<IconBellRinging size={12} />
							Unsnooze
						</button>
					) : (
						<button
							type="button"
							onClick={() => {
								setEditing((prev) => !prev);
								setDays(30);
								setReason("");
							}}
							className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
						>
							<IconBellOff size={12} />
							Snooze
						</button>
					)}
				</div>
			</div>

			{editing && (
				<div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-border bg-background/70 p-2 text-xs">
					<select
						aria-label="Snooze duration"
						value={days}
						onChange={(e) => setDays(Number(e.target.value))}
						className="rounded border border-border bg-card px-2 py-1 text-xs"
					>
						<option value={7}>7 days</option>
						<option value={30}>30 days</option>
						<option value={90}>90 days</option>
					</select>
					<input
						type="text"
						value={reason}
						onChange={(e) => setReason(e.target.value)}
						placeholder="Short reason (optional)"
						className="min-w-[180px] flex-1 rounded border border-border bg-card px-2 py-1 text-xs outline-none focus:border-primary"
					/>
					<button
						type="button"
						disabled={busy}
						onClick={async () => {
							await onSnooze(item.item_key, days, reason.trim());
							setEditing(false);
							setReason("");
						}}
						className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
					>
						Save
					</button>
					<button
						type="button"
						onClick={() => setEditing(false)}
						className="rounded border border-border px-2 py-1 text-xs text-muted-foreground"
					>
						Cancel
					</button>
				</div>
			)}
		</div>
	);
}
