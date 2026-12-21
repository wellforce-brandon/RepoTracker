import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { HelpPopover } from "./HelpPopover";

export interface ViewIntroHeaderProps {
	title: string;
	subtitle: string;
	helpTitle?: string;
	helpBody?: string;
	helpBullets?: readonly string[];
	badge?: ReactNode;
	actions?: ReactNode;
	className?: string;
}

export function ViewIntroHeader({
	title,
	subtitle,
	helpTitle,
	helpBody,
	helpBullets,
	badge,
	actions,
	className,
}: ViewIntroHeaderProps) {
	return (
		<div
			className={cn(
				"flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[var(--line)] bg-[var(--panel)]/60 px-3 py-2",
				className,
			)}
		>
			<div className="min-w-0 flex-1">
				<div className="flex flex-wrap items-center gap-2">
					<h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text)]">
						{title}
					</h1>
					{helpTitle && helpBody && (
						<HelpPopover
							title={helpTitle}
							body={helpBody}
							bullets={helpBullets}
							label={`Help for ${title}`}
						/>
					)}
					{badge}
				</div>
				<p className="mt-0.5 truncate text-xs text-[var(--text-2)]" title={subtitle}>
					{subtitle}
				</p>
			</div>
			{actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
		</div>
	);
}
