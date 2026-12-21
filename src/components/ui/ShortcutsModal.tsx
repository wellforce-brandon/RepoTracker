import { useExperienceMode } from "@/hooks/useExperienceMode";
import { getWorkspaceCopy } from "@/lib/ui-copy";
import { V2Modal } from "./V2Modal";

interface ShortcutsModalProps {
	open: boolean;
	onClose: () => void;
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
	const { mode, isEveryday } = useExperienceMode();
	const workspaceList = [
		getWorkspaceCopy("home", mode).tabLabel,
		getWorkspaceCopy("dashboard", mode).tabLabel,
		getWorkspaceCopy("pull-review", mode).tabLabel,
		getWorkspaceCopy("plans", mode).tabLabel,
		getWorkspaceCopy("radar", mode).tabLabel,
		getWorkspaceCopy("machines", mode).tabLabel,
	].join(", ");

	const shortcuts: Array<{ keys: string; label: string }> = [
		{ keys: "1 to 6", label: `Switch top tabs (${workspaceList})` },
		{ keys: ",", label: "Open Settings" },
		{
			keys: "[",
			label: isEveryday ? "Show or hide left sidebar" : "Toggle left contextual slice rail",
		},
		{
			keys: "P",
			label: isEveryday
				? "Show or hide right details panel"
				: "Toggle docked right inspector panel",
		},
		{ keys: "/", label: "Focus search box" },
		{ keys: "Up / Down", label: "Step selected row (flips pages automatically)" },
		{ keys: "Left / Right", label: "Turn table pages" },
		{ keys: "Shift + Left / Right", label: "Turn visible table columns" },
		{ keys: "?", label: "Open keyboard shortcuts" },
		{ keys: "Esc", label: "Close open modal" },
	];

	return (
		<V2Modal
			open={open}
			title="Keyboard Shortcuts"
			subtitle="Single-key shortcuts pause automatically while typing inside any input."
			maxWidthClass="max-w-md"
			onClose={onClose}
			footer={
				<button type="button" onClick={onClose} className="rt-key">
					Done
				</button>
			}
		>
			<div className="space-y-1.5">
				{shortcuts.map((entry) => (
					<div
						key={entry.keys}
						className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-xs"
					>
						<span className="text-[var(--text-2)]">{entry.label}</span>
						<kbd className="rt-sunken shrink-0 px-2 py-1 font-mono text-[11px] font-semibold text-[var(--text)]">
							{entry.keys}
						</kbd>
					</div>
				))}
			</div>
		</V2Modal>
	);
}
