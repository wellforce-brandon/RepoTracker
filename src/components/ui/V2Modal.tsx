import { IconX } from "@tabler/icons-react";
import { type ReactNode, useEffect } from "react";
import { cn } from "@/lib/cn";

interface V2ModalProps {
	open: boolean;
	title: string;
	subtitle?: string;
	maxWidthClass?: string;
	dismissOnBackdrop?: boolean;
	disableClose?: boolean;
	onClose: () => void;
	children: ReactNode;
	footer?: ReactNode;
}

export function V2Modal({
	open,
	title,
	subtitle,
	maxWidthClass = "max-w-xl",
	dismissOnBackdrop = true,
	disableClose = false,
	onClose,
	children,
	footer,
}: V2ModalProps) {
	useEffect(() => {
		if (!open) return;
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.stopPropagation();
				if (!disableClose) onClose();
			}
		};
		window.addEventListener("keydown", handleKey, true);
		return () => window.removeEventListener("keydown", handleKey, true);
	}, [open, disableClose, onClose]);

	if (!open) return null;

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center p-4"
			role="dialog"
			aria-modal="true"
			aria-label={title}
			data-rt-modal="true"
		>
			<button
				type="button"
				aria-label="Close modal"
				onClick={dismissOnBackdrop && !disableClose ? onClose : undefined}
				disabled={disableClose}
				className="fixed inset-0 cursor-default"
				style={{ background: "var(--scrim)" }}
			/>
			<div
				className={cn(
					"relative z-10 flex max-h-[85vh] w-full flex-col overflow-hidden rounded-2xl border border-[var(--line-2)]",
					maxWidthClass,
				)}
				style={{ background: "var(--float)", boxShadow: "var(--depth-float)" }}
			>
				<div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
					<div className="min-w-0">
						<h2 className="rt-display truncate text-2xl leading-tight text-[var(--text)]">
							{title}
						</h2>
						{subtitle && <p className="mt-0.5 text-xs text-[var(--text-2)]">{subtitle}</p>}
					</div>
					{!disableClose && (
						<button
							type="button"
							aria-label="Close"
							onClick={onClose}
							className="rt-key min-h-[30px] shrink-0 px-2"
						>
							<IconX size={15} />
						</button>
					)}
				</div>

				<div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

				{footer && (
					<div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--line)] bg-[var(--panel)] px-5 py-3">
						{footer}
					</div>
				)}
			</div>
		</div>
	);
}
