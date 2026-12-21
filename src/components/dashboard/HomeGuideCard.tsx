import { IconChevronDown, IconChevronUp, IconInfoCircle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { ActionSafetyBanner } from "@/components/ui/ActionSafetyBanner";
import { getConfig, setConfig } from "@/hooks/useConfig";

export interface HomeGuideCardProps {
	defaultDismissed?: boolean;
}

export function HomeGuideCard({ defaultDismissed = false }: HomeGuideCardProps) {
	const [guideDismissed, setGuideDismissed] = useState(defaultDismissed);

	useEffect(() => {
		let cancelled = false;
		void getConfig("home_guide_dismissed")
			.then((val) => {
				if (!cancelled && val === "true") {
					setGuideDismissed(true);
				}
			})
			.catch((err) => {
				console.error("[HomeGuideCard] failed to read home_guide_dismissed:", err);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	function handleToggleGuide(dismiss: boolean) {
		setGuideDismissed(dismiss);
		void setConfig("home_guide_dismissed", dismiss ? "true" : "false").catch((err) => {
			console.error("[HomeGuideCard] failed to save home_guide_dismissed:", err);
		});
	}

	return (
		<section className="rt-panel p-3.5">
			<div className="flex items-center justify-between gap-2">
				<div className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
					<IconInfoCircle size={15} className="text-[var(--accent-ink)]" />
					<span>How RepoTracker works</span>
				</div>
				<button
					type="button"
					aria-expanded={!guideDismissed}
					onClick={() => handleToggleGuide(!guideDismissed)}
					className="inline-flex items-center gap-1 rounded border border-[var(--line-2)] bg-[var(--well)] px-2 py-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)]"
				>
					{guideDismissed ? (
						<>
							<IconChevronDown size={13} />
							<span>Show quick guide</span>
						</>
					) : (
						<>
							<IconChevronUp size={13} />
							<span>Hide guide</span>
						</>
					)}
				</button>
			</div>

			{!guideDismissed && (
				<div className="mt-2.5 space-y-2.5">
					<ActionSafetyBanner
						tone="readonly"
						compact
						description="Checking your projects is read-only. RepoTracker never edits your files or runs updates until you click an action button."
					/>
					<div className="grid grid-cols-1 gap-2 text-xs text-[var(--text-2)] md:grid-cols-3">
						<div className="rounded-lg border border-[var(--line)] bg-[var(--well)] p-2.5">
							<div className="font-semibold text-[var(--text)]">1. Check safely</div>
							<p className="mt-1 leading-relaxed">
								RepoTracker inspects your folders and sorts updates into Safe to Update vs. Needs
								Care before changing anything.
							</p>
						</div>
						<div className="rounded-lg border border-[var(--line)] bg-[var(--well)] p-2.5">
							<div className="font-semibold text-[var(--text)]">2. Know before you click</div>
							<p className="mt-1 leading-relaxed">
								Every action bar shows whether a button is read-only, downloads updates, edits a
								local file, or runs on another computer.
							</p>
						</div>
						<div className="rounded-lg border border-[var(--line)] bg-[var(--well)] p-2.5">
							<div className="font-semibold text-[var(--text)]">3. Everyday or Advanced</div>
							<p className="mt-1 leading-relaxed">
								Use the Everyday / Advanced toggle in the top bar anytime to reveal raw git details,
								parser stats, and developer tools.
							</p>
						</div>
					</div>
				</div>
			)}
		</section>
	);
}
