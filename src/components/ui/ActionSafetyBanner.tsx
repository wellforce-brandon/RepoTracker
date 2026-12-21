import { IconCloudComputing, IconEye, IconFilePencil, IconShieldCheck } from "@tabler/icons-react";
import { cn } from "@/lib/cn";

export type ActionSafetyTone = "readonly" | "safe_pull" | "edits_local" | "runs_remote";

export interface ActionSafetyBannerProps {
	tone: ActionSafetyTone;
	description: string;
	badgeLabel?: string;
	computerName?: string;
	compact?: boolean;
	className?: string;
}

const TONE_META: Record<
	ActionSafetyTone,
	{
		defaultBadge: string;
		containerCls: string;
		badgeCls: string;
		Icon: typeof IconEye;
	}
> = {
	readonly: {
		defaultBadge: "Read-only",
		containerCls: "border-[var(--line-2)] bg-[var(--well)] text-[var(--text-2)]",
		badgeCls: "border-[var(--line-2)] bg-[var(--panel)] text-[var(--text)]",
		Icon: IconEye,
	},
	safe_pull: {
		defaultBadge: "Safe update",
		containerCls: "border-success/40 bg-success/10 text-[var(--text)]",
		badgeCls: "border-success/50 bg-success/15 text-success",
		Icon: IconShieldCheck,
	},
	edits_local: {
		defaultBadge: "Edits local file",
		containerCls: "border-warning/40 bg-warning/10 text-[var(--text)]",
		badgeCls: "border-warning/50 bg-warning/15 text-warning",
		Icon: IconFilePencil,
	},
	runs_remote: {
		defaultBadge: "Runs remotely",
		containerCls: "border-[var(--info)]/40 bg-[var(--info)]/10 text-[var(--text)]",
		badgeCls: "border-[var(--info)]/50 bg-[var(--info)]/15 text-[var(--info)]",
		Icon: IconCloudComputing,
	},
};

export function ActionSafetyBanner({
	tone,
	description,
	badgeLabel,
	computerName,
	compact = false,
	className,
}: ActionSafetyBannerProps) {
	const meta = TONE_META[tone];
	const Icon = meta.Icon;
	const resolvedBadge =
		badgeLabel ??
		(tone === "runs_remote" && computerName ? `Runs on ${computerName}` : meta.defaultBadge);

	return (
		<div
			className={cn(
				"flex flex-wrap items-center gap-2 rounded-lg border",
				compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs",
				meta.containerCls,
				className,
			)}
		>
			<span
				className={cn(
					"inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-semibold leading-tight",
					compact ? "text-[10px]" : "text-[11px]",
					meta.badgeCls,
				)}
			>
				<Icon size={compact ? 11 : 13} aria-hidden="true" />
				<span>{resolvedBadge}</span>
			</span>
			<span className="min-w-0 flex-1 text-[var(--text-2)]">{description}</span>
		</div>
	);
}
