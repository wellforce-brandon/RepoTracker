interface ActivityBarProps {
	active: boolean;
	label?: string | null;
}

export function computeBackgroundActivityLabel(args: {
	updaterStatus: string;
	localSnapshotLoading: boolean;
	remoteLoading: boolean;
	attentionLoading: boolean;
	machinesBusy: boolean;
	pullBusyLabel: string | null;
}): string | null {
	if (args.updaterStatus === "installing") return "Installing update and restarting...";
	if (args.updaterStatus === "downloading") return "Downloading update...";
	if (args.updaterStatus === "checking") return "Checking for updates...";
	if (args.localSnapshotLoading) return "Refreshing local status...";
	if (args.remoteLoading) return "Syncing remote machine...";
	if (args.attentionLoading) return "Refreshing Radar...";
	if (args.machinesBusy) return "Updating connected machines...";
	return args.pullBusyLabel;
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
