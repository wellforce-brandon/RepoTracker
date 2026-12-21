import { useEffect } from "react";
import type { DashboardView } from "@/components/dashboard/WorkspaceTopbar";
import { isModalOpen, isTypingTarget } from "@/lib/keyboard";

const VIEW_SHORTCUTS: Record<string, DashboardView> = {
	"1": "home",
	"2": "dashboard",
	"3": "pull-review",
	"4": "plans",
	"5": "radar",
	"6": "machines",
	",": "settings",
};

interface UseDashboardShortcutsOptions {
	onChangeView: (view: DashboardView) => void;
	onToggleRail: () => void;
	onToggleInspector: () => void;
	onOpenShortcuts: () => void;
}

export function useDashboardShortcuts({
	onChangeView,
	onToggleRail,
	onToggleInspector,
	onOpenShortcuts,
}: UseDashboardShortcutsOptions) {
	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target) || isModalOpen()) return;

			if (e.key === "[") {
				e.preventDefault();
				onToggleRail();
			} else if (e.key === "p" || e.key === "P") {
				e.preventDefault();
				onToggleInspector();
			} else if (e.key === "?") {
				e.preventDefault();
				onOpenShortcuts();
			} else if (e.key === "/") {
				const searchEl = document.querySelector<HTMLInputElement>('[data-rt-search="true"]');
				if (searchEl) {
					e.preventDefault();
					searchEl.focus();
				}
			} else {
				const shortcutView = VIEW_SHORTCUTS[e.key];
				if (shortcutView) {
					e.preventDefault();
					onChangeView(shortcutView);
				}
			}
		};
		window.addEventListener("keydown", handleKey);
		return () => window.removeEventListener("keydown", handleKey);
	}, [onChangeView, onToggleRail, onToggleInspector, onOpenShortcuts]);
}
