import { IconArrowRight } from "@tabler/icons-react";
import type { ComponentType } from "react";
import { cn } from "@/lib/cn";

export type HomeSummaryTone = "ok" | "warn" | "info" | "neutral";

export interface HomeSummaryBadge {
	label: string;
	tone?: HomeSummaryTone;
}

export interface HomeSummaryCardProps {
	title: string;
	icon: ComponentType<{ size?: number; className?: string }>;
	statusLabel: string;
	statusTone: HomeSummaryTone;
	headline: string;
	description: string;
	badges?: readonly HomeSummaryBadge[];
	primaryActionLabel: string;
	onPrimaryAction: () => void;
	secondaryActionLabel?: string;
	onSecondaryAction?: () => void;
}

const TONE_BADGE_CLASSES: Record<HomeSummaryTone, string> = {
	ok: "border-success/45 bg-success/12 text-success",
	warn: "border-warning/45 bg-warning/12 text-warning",
	info: "border-[var(--info)]/45 bg-[var(--info)]/12 text-[var(--info)]",
	neutral: "border-[var(--line-2)] bg-[var(--well)] text-[var(--text-2)]",
};

export function HomeSummaryCard({
	title,
	icon: Icon,
	statusLabel,
	statusTone,
	headline,
	description,
	badges,
	primaryActionLabel,
	onPrimaryAction,
	secondaryActionLabel,
	onSecondaryAction,
}: HomeSummaryCardProps) {
	return (
		<section className="rt-panel flex min-w-0 flex-col justify-between gap-3 p-4">
			<div className="space-y-2.5">
				<div className="flex items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-2">
						<span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line-2)] bg-[var(--well)] text-[var(--accent-ink)]">
							<Icon size={16} />
						</span>
						<h2 className="truncate text-sm font-semibold text-[var(--text)]">{title}</h2>
					</div>
					<span
						className={cn(
							"inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight",
							TONE_BADGE_CLASSES[statusTone],
						)}
					>
						{statusLabel}
					</span>
				</div>

				<div>
					<div className="text-lg font-semibold tracking-tight text-[var(--text)]">{headline}</div>
					<p className="mt-1 text-xs leading-relaxed text-[var(--text-2)]">{description}</p>
				</div>

				{badges && badges.length > 0 && (
					<div className="flex flex-wrap items-center gap-1.5 pt-0.5">
						{badges.map((badge) => (
							<span
								key={badge.label}
								className={cn(
									"inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
									TONE_BADGE_CLASSES[badge.tone ?? "neutral"],
								)}
							>
								{badge.label}
							</span>
						))}
					</div>
				)}
			</div>

			<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
				<button
					type="button"
					onClick={onPrimaryAction}
					className="rt-key-primary min-h-[32px] px-3 text-xs"
				>
					<span>{primaryActionLabel}</span>
					<IconArrowRight size={14} />
				</button>
				{secondaryActionLabel && onSecondaryAction && (
					<button
						type="button"
						onClick={onSecondaryAction}
						className="rt-key min-h-[30px] px-2.5 text-xs"
					>
						{secondaryActionLabel}
					</button>
				)}
			</div>
		</section>
	);
}
