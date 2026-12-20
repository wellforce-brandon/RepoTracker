import { cn } from "@/lib/cn";
import type { VisualPlanStatus } from "@/lib/plan-visual-model";
import { stageRingStrokeVar } from "@/lib/plan-visual-styles";

interface PlanProgressRingProps {
	percent: number;
	status: VisualPlanStatus;
	size?: number;
	strokeWidth?: number;
	className?: string;
}

export function PlanProgressRing({
	percent,
	status,
	size = 44,
	strokeWidth = 4,
	className,
}: PlanProgressRingProps) {
	const clamped = Math.max(0, Math.min(100, Math.round(percent)));
	const radius = (size - strokeWidth) / 2;
	const circumference = 2 * Math.PI * radius;
	const dashOffset = circumference * (1 - clamped / 100);
	const strokeColor = stageRingStrokeVar(status, clamped);

	return (
		<div
			role="progressbar"
			aria-valuenow={clamped}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-label={`${clamped}% complete`}
			className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
			style={{ width: size, height: size }}
		>
			<svg width={size} height={size} className="-rotate-90" aria-hidden="true">
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke="var(--line)"
					strokeWidth={strokeWidth}
				/>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke={strokeColor}
					strokeWidth={strokeWidth}
					strokeLinecap="round"
					strokeDasharray={circumference}
					strokeDashoffset={dashOffset}
				/>
			</svg>
			<span className="absolute font-mono text-[10px] font-semibold text-[var(--text)]">
				{clamped}%
			</span>
		</div>
	);
}
