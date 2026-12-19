import {
	IconBellOff,
	IconBellRinging,
	IconChevronLeft,
	IconChevronRight,
	IconExternalLink,
	IconX,
} from "@tabler/icons-react";
import { useState } from "react";
import { formatAgeDuration, type WorkerAttentionItem } from "@/types/worker";
import { RADAR_KIND_LABELS } from "./RadarItemRow";

interface RadarInspectorProps {
	item: WorkerAttentionItem | null;
	machineName?: string;
	positionLabel?: string;
	busy: boolean;
	onPrev?: () => void;
	onNext?: () => void;
	onClose: () => void;
	onSelect: (item: WorkerAttentionItem) => void;
	onSnooze: (itemKey: string, days: number, reason: string) => Promise<void>;
	onUnsnooze: (itemKey: string) => Promise<void>;
}

export function RadarInspector({
	item,
	machineName,
	positionLabel,
	busy,
	onPrev,
	onNext,
	onClose,
	onSelect,
	onSnooze,
	onUnsnooze,
}: RadarInspectorProps) {
	const [reason, setReason] = useState("");

	if (!item) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-3)]">
				<p className="rt-display text-2xl text-[var(--text-2)]">Alert Details</p>
				<p>Select a Radar item to inspect details, jump to the repo, or snooze it.</p>
			</div>
		);
	}

	const isSnoozed = Boolean(item.snoozed_until);
	const sevLabel = item.severity >= 3 ? "High" : item.severity === 2 ? "Medium" : "Low";
	const sevColor =
		item.severity >= 3 ? "var(--danger)" : item.severity === 2 ? "var(--warning)" : "var(--info)";

	return (
		<div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
			<div className="flex shrink-0 items-center justify-between gap-2">
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label="Previous alert"
						disabled={!onPrev}
						onClick={onPrev}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronLeft size={14} />
					</button>
					<button
						type="button"
						aria-label="Next alert"
						disabled={!onNext}
						onClick={onNext}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronRight size={14} />
					</button>
				</div>
				{positionLabel && (
					<span className="font-mono text-[11px] text-[var(--text-3)]">{positionLabel}</span>
				)}
				<button
					type="button"
					aria-label="Close inspector"
					onClick={onClose}
					className="rt-key min-h-[26px] px-1.5"
				>
					<IconX size={14} />
				</button>
			</div>

			<div className="shrink-0">
				<h2 className="rt-display text-[26px] leading-tight text-[var(--text)]">
					{RADAR_KIND_LABELS[item.kind] ?? item.kind}
				</h2>
				<div className="truncate font-mono text-[11px] text-[var(--text-3)]">
					{item.repo_key} · {machineName ?? item.machine_id}
				</div>
			</div>

			<div className="rt-sunken shrink-0 space-y-2 p-3">
				<div className="flex items-center justify-between text-xs">
					<span className="font-semibold" style={{ color: sevColor }}>
						{sevLabel} priority
					</span>
					<span className="font-mono text-[11px] text-[var(--text-3)]">
						{formatAgeDuration(item.age_secs)}
					</span>
				</div>
				<p className="text-xs leading-relaxed text-[var(--text-2)]">{item.reason}</p>
				{isSnoozed && item.snooze_reason && (
					<div className="rounded border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] text-[var(--accent-ink)]">
						Snoozed: {item.snooze_reason}
					</div>
				)}
			</div>

			<button
				type="button"
				onClick={() => onSelect(item)}
				className="rt-key-primary w-full justify-center"
			>
				<IconExternalLink size={14} />
				Jump to Repo
			</button>

			<div className="mt-auto space-y-2 border-t border-[var(--line)] pt-3">
				{isSnoozed ? (
					<button
						type="button"
						disabled={busy}
						onClick={() => void onUnsnooze(item.item_key)}
						className="rt-key w-full justify-center"
					>
						<IconBellRinging size={14} />
						Unsnooze Alert
					</button>
				) : (
					<>
						<div className="font-mono text-[10px] font-semibold uppercase text-[var(--text-3)]">
							Snooze Alert
						</div>
						<input
							type="text"
							value={reason}
							onChange={(e) => setReason(e.target.value)}
							placeholder="Short reason (optional)"
							className="rt-input min-h-[30px] w-full px-2.5 text-xs"
						/>
						<div className="grid grid-cols-3 gap-1.5">
							{[7, 30, 90].map((d) => (
								<button
									key={d}
									type="button"
									disabled={busy}
									onClick={async () => {
										await onSnooze(item.item_key, d, reason.trim());
										setReason("");
									}}
									className="rt-key min-h-[28px] text-xs"
								>
									<IconBellOff size={12} />
									{d}d
								</button>
							))}
						</div>
					</>
				)}
			</div>
		</div>
	);
}
