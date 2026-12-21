import { IconHelpCircle, IconX } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface HelpPopoverProps {
	title: string;
	body: string;
	bullets?: readonly string[];
	align?: "left" | "right";
	label?: string;
	className?: string;
}

export function HelpPopover({
	title,
	body,
	bullets,
	align = "left",
	label = "Explain this section",
	className,
}: HelpPopoverProps) {
	const [open, setOpen] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);
	const panelId = useId();

	useEffect(() => {
		if (!open) return;

		function handleKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") {
				e.stopPropagation();
				setOpen(false);
			}
		}

		function handlePointerDown(e: MouseEvent) {
			const node = containerRef.current;
			if (node && e.target instanceof Node && !node.contains(e.target)) {
				setOpen(false);
			}
		}

		document.addEventListener("keydown", handleKeyDown);
		document.addEventListener("mousedown", handlePointerDown);
		return () => {
			document.removeEventListener("keydown", handleKeyDown);
			document.removeEventListener("mousedown", handlePointerDown);
		};
	}, [open]);

	return (
		<div ref={containerRef} className={cn("relative inline-flex shrink-0", className)}>
			<button
				type="button"
				aria-expanded={open}
				aria-controls={panelId}
				aria-label={label}
				title={label}
				onClick={() => setOpen((prev) => !prev)}
				className={cn(
					"inline-flex h-6 w-6 items-center justify-center rounded-full border text-[var(--text-2)] transition-colors",
					open
						? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
						: "border-[var(--line-2)] bg-[var(--well)] hover:border-[var(--accent-dim)] hover:text-[var(--text)]",
				)}
			>
				<IconHelpCircle size={14} />
			</button>

			{open && (
				<section
					id={panelId}
					aria-label={title}
					className={cn(
						"absolute top-full z-50 mt-2 w-80 max-w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[var(--line-2)] bg-[var(--panel)] p-3 text-left text-xs text-[var(--text)]",
						align === "right" ? "right-0" : "left-0",
					)}
					style={{ boxShadow: "var(--depth-float)" }}
				>
					<div className="flex items-start justify-between gap-2">
						<div className="font-semibold text-[var(--text)]">{title}</div>
						<button
							type="button"
							aria-label="Close help"
							onClick={() => setOpen(false)}
							className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-transparent text-[var(--text-3)] hover:border-[var(--line-2)] hover:text-[var(--text)]"
						>
							<IconX size={13} />
						</button>
					</div>
					<p className="mt-1.5 leading-relaxed text-[var(--text-2)]">{body}</p>
					{bullets && bullets.length > 0 && (
						<ul className="mt-2 space-y-1 border-t border-[var(--line)] pt-2 text-[11.5px] text-[var(--text-2)]">
							{bullets.map((item) => (
								<li key={item} className="flex items-start gap-1.5">
									<span
										aria-hidden="true"
										className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]"
									/>
									<span>{item}</span>
								</li>
							))}
						</ul>
					)}
				</section>
			)}
		</div>
	);
}
