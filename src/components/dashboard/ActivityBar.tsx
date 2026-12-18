interface ActivityBarProps {
	active: boolean;
	label?: string | null;
}

export function ActivityBar({ active, label }: ActivityBarProps) {
	return (
		<output
			aria-busy={active || undefined}
			aria-label={active ? (label ?? "Background activity") : undefined}
			className={
				active
					? "block h-0.5 w-full shrink-0 overflow-hidden bg-primary/15"
					: "block h-0.5 w-full shrink-0 overflow-hidden bg-transparent"
			}
			title={active ? (label ?? "Working in background...") : undefined}
		>
			{active && <div className="animate-indeterminate-bar h-full w-1/3 rounded-full bg-primary" />}
		</output>
	);
}
