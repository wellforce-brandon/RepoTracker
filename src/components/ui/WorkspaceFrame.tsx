import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface WorkspaceFrameProps {
	leftRail?: ReactNode;
	leftRailOpen?: boolean;
	leftRailWidthClass?: string;
	header: ReactNode;
	banner?: ReactNode;
	center: ReactNode;
	inspector?: ReactNode;
	inspectorOpen?: boolean;
	inspectorWidthClass?: string;
	floatingBar?: ReactNode;
}

export function WorkspaceFrame({
	leftRail,
	leftRailOpen = true,
	leftRailWidthClass = "w-[200px]",
	header,
	banner,
	center,
	inspector,
	inspectorOpen = true,
	inspectorWidthClass = "w-[360px]",
	floatingBar,
}: WorkspaceFrameProps) {
	return (
		<div className="flex h-full min-h-0 flex-1 overflow-hidden">
			{leftRail && leftRailOpen && (
				<aside
					className={cn(
						"rt-rail flex shrink-0 flex-col gap-1 overflow-hidden px-2.5 py-3",
						leftRailWidthClass,
					)}
				>
					{leftRail}
				</aside>
			)}

			<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-hidden p-3">
				<div className="flex shrink-0 items-center gap-2.5">{header}</div>
				{banner && <div className="shrink-0">{banner}</div>}

				<div className="flex min-h-0 min-w-0 flex-1 gap-3 overflow-hidden">
					<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden">
						<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{center}</div>
						{floatingBar && <div className="shrink-0">{floatingBar}</div>}
					</div>

					{inspector && inspectorOpen && (
						<aside
							className={cn(
								"rt-inspector flex shrink-0 flex-col overflow-hidden p-3.5",
								inspectorWidthClass,
							)}
						>
							{inspector}
						</aside>
					)}
				</div>
			</div>
		</div>
	);
}
