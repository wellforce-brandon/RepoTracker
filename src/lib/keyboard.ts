export function isTypingTarget(target: EventTarget | null): boolean {
	const el = target as HTMLElement | null;
	if (!el) return false;
	return (
		el.tagName === "INPUT" ||
		el.tagName === "TEXTAREA" ||
		el.tagName === "SELECT" ||
		el.isContentEditable
	);
}

export function isModalOpen(): boolean {
	return (
		typeof document !== "undefined" && Boolean(document.querySelector('[data-rt-modal="true"]'))
	);
}
