import {
	IconAlertTriangle,
	IconArrowRight,
	IconCheck,
	IconCopy,
	IconLoader2,
	IconLock,
	IconSend,
	IconSparkles,
	IconX,
} from "@tabler/icons-react";
import { usePrepWizard } from "@/hooks/usePrepWizard";
import { cn } from "@/lib/cn";
import type { PrepHandoffMode } from "@/types/prep";
import type { RepoState } from "@/types/snapshot";
import { PrepRepoSidebar } from "./PrepRepoSidebar";

const MODES: Array<{ value: PrepHandoffMode; label: string }> = [
	{ value: "initial", label: "Initial prep" },
	{ value: "upgrade", label: "Upgrade" },
	{ value: "remove", label: "Remove" },
];

interface PrepModalProps {
	open: boolean;
	repos: RepoState[];
	workerConfigured: boolean;
	onClose: () => void;
	onRefreshLocalPlans?: () => Promise<void>;
}

export function PrepModal({
	open,
	repos,
	workerConfigured,
	onClose,
	onRefreshLocalPlans,
}: PrepModalProps) {
	const wizard = usePrepWizard({ open, repos, workerConfigured, onRefreshLocalPlans });

	if (!open) return null;

	const selected = wizard.selectedItem;
	const report = wizard.scanReport;

	return (
		<div
			data-rt-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
			style={{ background: "var(--scrim)" }}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="prep-modal-title"
				className="flex h-[84vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--line-2)]"
				style={{ background: "var(--float)", boxShadow: "var(--depth-float)" }}
			>
				<div className="flex items-center justify-between border-b border-border px-4 py-3">
					<div className="flex items-center gap-2">
						<IconSparkles size={18} className="text-primary" />
						<div>
							<h2 id="prep-modal-title" className="text-sm font-semibold text-foreground">
								Prep Repositories for Conventions v1
							</h2>
							<p className="text-[11px] text-muted-foreground">
								Read-only scanner builds a tailored handoff for your coding agent; RepoTracker never
								edits repos directly.
							</p>
						</div>
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close Prep modal"
						className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
					>
						<IconX size={18} />
					</button>
				</div>

				{wizard.queue.length === 0 ? (
					<div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
						No local repositories found in the latest scan. Run a local scan first.
					</div>
				) : (
					<div className="flex min-h-0 flex-1">
						<PrepRepoSidebar
							queue={wizard.queue}
							selectedKey={selected?.repo.repo_key ?? null}
							onSelect={wizard.selectRepo}
						/>

						<div className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
							{selected && (
								<>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<div className="min-w-0">
											<div className="flex items-center gap-2">
												<h3 className="truncate text-base font-semibold text-foreground">
													{selected.repo.name}
												</h3>
												{selected.isSharedOrg && (
													<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] font-medium text-warning">
														Shared org (PR-only)
													</span>
												)}
												{selected.dirty && (
													<span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
														Dirty / Detached
													</span>
												)}
											</div>
											<div className="truncate font-mono text-[11px] text-muted-foreground">
												{selected.repo.repo_key} · {selected.repo.path}
											</div>
										</div>

										<div className="inline-flex rounded-lg border border-border bg-muted/30 p-0.5 text-xs">
											{MODES.map((m) => (
												<button
													key={m.value}
													type="button"
													onClick={() => wizard.setMode(m.value)}
													className={cn(
														"rounded-md px-2.5 py-1 font-medium transition-colors",
														wizard.mode === m.value
															? "bg-primary/15 text-primary"
															: "text-muted-foreground hover:text-foreground",
													)}
												>
													{m.label}
												</button>
											))}
										</div>
									</div>

									{report && (
										<div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs md:grid-cols-4">
											<div>
												<div className="text-[10px] uppercase text-muted-foreground">
													Instruction files
												</div>
												<div className="font-mono text-foreground">
													{report.instruction_files.length > 0
														? report.instruction_files.map((f) => f.path).join(", ")
														: "None"}
												</div>
											</div>
											<div>
												<div className="text-[10px] uppercase text-muted-foreground">
													Plan folders
												</div>
												<div className="font-mono text-foreground">
													{report.plan_folders.length > 0
														? report.plan_folders.join(", ")
														: "None (tasks/)"}
												</div>
											</div>
											<div>
												<div className="text-[10px] uppercase text-muted-foreground">CI checks</div>
												<div className="font-mono text-foreground">
													{report.ci_markdown_workflows.length > 0
														? report.ci_markdown_workflows.join(", ")
														: "No markdown lint"}
												</div>
											</div>
											<div>
												<div className="text-[10px] uppercase text-muted-foreground">
													Config & Status
												</div>
												<div className="font-mono text-foreground">
													{report.local_only
														? "Local-only"
														: report.config_present
															? `v${report.convention_version ?? "?"}`
															: "Not prepped"}
												</div>
											</div>
										</div>
									)}

									{report && report.warnings.length > 0 && (
										<div className="space-y-1 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning">
											{report.warnings.map((w) => (
												<div key={w} className="flex items-start gap-1.5">
													<IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
													<span>{w}</span>
												</div>
											))}
										</div>
									)}

									<div className="flex min-h-0 flex-1 flex-col gap-1">
										<div className="flex items-center justify-between text-xs">
											<span className="font-medium text-foreground">
												Editable Handoff Prompt
												{wizard.bundle ? ` (branch: ${wizard.bundle.branch_name})` : ""}
											</span>
											{wizard.loadingRepo && (
												<span className="inline-flex items-center gap-1 text-muted-foreground">
													<IconLoader2 size={12} className="animate-spin" />
													Scanning repo...
												</span>
											)}
										</div>
										<textarea
											aria-label="Editable prep handoff prompt"
											value={wizard.promptText}
											onChange={(e) => wizard.setPromptText(e.target.value)}
											className="min-h-[220px] flex-1 resize-none rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground outline-none focus:border-primary"
										/>
									</div>

									{wizard.error && (
										<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
											{wizard.error}
										</div>
									)}
									{wizard.notice && (
										<div className="flex items-center gap-1.5 rounded-lg border border-success/40 bg-success/10 p-2.5 text-xs text-success">
											<IconCheck size={14} className="shrink-0" />
											<span>{wizard.notice}</span>
										</div>
									)}

									<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
										<div className="flex flex-wrap items-center gap-2">
											<button
												type="button"
												disabled={wizard.actionBusy || wizard.loadingRepo}
												onClick={() => void wizard.handleLocalOnly()}
												className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
												title="Track this repo locally without writing any files inside it"
											>
												<IconLock size={14} />
												Use local-only mode
											</button>
											<button
												type="button"
												disabled={wizard.actionBusy}
												onClick={() => void wizard.handleSkip()}
												className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
											>
												Skip
												<IconArrowRight size={13} />
											</button>
										</div>

										<div className="flex flex-wrap items-center gap-2">
											<button
												type="button"
												disabled={wizard.actionBusy || wizard.loadingRepo || !wizard.promptText}
												onClick={() => void wizard.handleCopyHandoff()}
												className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
											>
												<IconCopy size={14} />
												Copy handoff
											</button>
											<button
												type="button"
												disabled={wizard.actionBusy || wizard.loadingRepo || !wizard.promptText}
												onClick={() => void wizard.handleSendToT3()}
												className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
											>
												<IconSend size={14} />
												Send to T3 Code
											</button>
										</div>
									</div>
								</>
							)}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
