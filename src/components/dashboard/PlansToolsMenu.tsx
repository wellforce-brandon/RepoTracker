import { IconChevronDown, IconSparkles, IconTags, IconTool } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";

export interface PlansToolsMenuProps {
	onOpenTaxonomy: () => void;
	onOpenRepoPrep: () => void;
}

export function PlansToolsMenu({ onOpenTaxonomy, onOpenRepoPrep }: PlansToolsMenuProps) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const menuId = useId();

	useEffect(() => {
		if (!open) return;
		function onKey(e: KeyboardEvent) {
			if (e.key === "Escape") setOpen(false);
		}
		function onClickOutside(e: MouseEvent) {
			if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) {
				setOpen(false);
			}
		}
		document.addEventListener("keydown", onKey);
		document.addEventListener("mousedown", onClickOutside);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("mousedown", onClickOutside);
		};
	}, [open]);

	return (
		<div ref={ref} className="relative inline-flex shrink-0">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={menuId}
				onClick={() => setOpen((prev) => !prev)}
				className="rt-key px-2.5"
			>
				<IconTool size={14} />
				<span>More Tools</span>
				<IconChevronDown size={13} />
			</button>

			{open && (
				<div
					id={menuId}
					role="menu"
					className="absolute top-full right-0 z-50 mt-1.5 w-72 rounded-xl border border-[var(--line-2)] bg-[var(--panel)] p-1.5"
					style={{ boxShadow: "var(--depth-float)" }}
				>
					<button
						type="button"
						role="menuitem"
						onClick={() => {
							setOpen(false);
							onOpenTaxonomy();
						}}
						className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
					>
						<IconTags size={15} className="mt-0.5 shrink-0 text-[var(--accent-ink)]" />
						<span className="min-w-0">
							<span className="block text-xs font-semibold text-[var(--text)]">
								Topic Labels (Taxonomy)
							</span>
							<span className="block text-[11px] text-[var(--text-2)]">
								Organize topic keywords used to categorize and group plans.
							</span>
						</span>
					</button>
					<button
						type="button"
						role="menuitem"
						onClick={() => {
							setOpen(false);
							onOpenRepoPrep();
						}}
						className="mt-0.5 flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
					>
						<IconSparkles size={15} className="mt-0.5 shrink-0 text-[var(--accent-ink)]" />
						<span className="min-w-0">
							<span className="block text-xs font-semibold text-[var(--text)]">
								Project Setup Check (Repo Prep)
							</span>
							<span className="block text-[11px] text-[var(--text-2)]">
								Check project folders for missing plan structure and hygiene files.
							</span>
						</span>
					</button>
				</div>
			)}
		</div>
	);
}
