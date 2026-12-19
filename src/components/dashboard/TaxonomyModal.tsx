import { IconCheck, IconLoader2, IconTag, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import {
	workerFetchTagProposals,
	workerFetchTags,
	workerResolveTagProposal,
} from "@/lib/tauri-tags";
import type { WorkerTagProposal, WorkerTagsResponse } from "@/types/tags";

interface TaxonomyModalProps {
	open: boolean;
	workerConfigured: boolean;
	onClose: () => void;
	onUpdated?: () => Promise<void>;
}

export function TaxonomyModal({ open, workerConfigured, onClose, onUpdated }: TaxonomyModalProps) {
	const [tagsData, setTagsData] = useState<WorkerTagsResponse | null>(null);
	const [proposals, setProposals] = useState<WorkerTagProposal[]>([]);
	const [mapTargets, setMapTargets] = useState<Record<string, string>>({});
	const [loading, setLoading] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		if (!workerConfigured) return;
		setLoading(true);
		setError(null);
		try {
			const [t, p] = await Promise.all([workerFetchTags(), workerFetchTagProposals("pending")]);
			setTagsData(t);
			setProposals(p.proposals);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLoading(false);
		}
	}, [workerConfigured]);

	useEffect(() => {
		if (open) void load();
	}, [open, load]);

	if (!open) return null;

	async function handleAction(proposal: WorkerTagProposal, action: "approve" | "map" | "reject") {
		setBusyId(proposal.proposal_id);
		setError(null);
		try {
			await workerResolveTagProposal({
				action,
				proposalId: proposal.proposal_id,
				targetSlug: action === "map" ? mapTargets[proposal.proposal_id] || "coding" : undefined,
			});
			await load();
			if (onUpdated) await onUpdated();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusyId(null);
		}
	}

	const allSlugs = [
		...(tagsData?.categories ?? []).map((c) => c.tag_slug),
		...(tagsData?.subtopics ?? []).map((s) => s.tag_slug),
	];

	return (
		<div
			data-rt-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
			style={{ background: "var(--scrim)" }}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="taxonomy-modal-title"
				className="flex max-h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--line-2)]"
				style={{ background: "var(--float)", boxShadow: "var(--depth-float)" }}
			>
				<div className="flex items-center justify-between border-b border-border px-4 py-3">
					<div className="flex items-center gap-2">
						<IconTag size={18} className="text-primary" />
						<div>
							<h2 id="taxonomy-modal-title" className="text-sm font-semibold text-foreground">
								Topic Tag Taxonomy {tagsData ? `(v${tagsData.taxonomy_version})` : ""}
							</h2>
							<p className="text-[11px] text-muted-foreground">
								Manage seeded categories, approved subtopics, and agent-submitted tag proposals.
							</p>
						</div>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
					>
						<IconX size={18} />
					</button>
				</div>

				<div className="flex-1 space-y-4 overflow-auto p-4 text-xs">
					{!workerConfigured ? (
						<p className="text-muted-foreground">
							Connect the Cloudflare Worker in Settings to manage shared D1 taxonomy and proposals.
						</p>
					) : loading && !tagsData ? (
						<div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
							<IconLoader2 size={16} className="animate-spin" />
							Loading taxonomy...
						</div>
					) : (
						<>
							{error && (
								<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-destructive">
									{error}
								</div>
							)}

							{tagsData && (
								<div>
									<div className="mb-2 flex items-center justify-between">
										<h3 className="font-semibold text-foreground">
											Categories ({tagsData.categories.length}/{tagsData.max_categories})
										</h3>
										<span className="text-muted-foreground">
											Subtopic cap: {tagsData.max_subtopics_per_category}/category
										</span>
									</div>
									<div className="flex flex-wrap gap-1.5">
										{tagsData.categories.map((cat) => (
											<span
												key={cat.tag_slug}
												className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-foreground"
											>
												<span>{cat.label}</span>
												<span className="font-mono text-[10px] text-muted-foreground">
													({cat.plan_count})
												</span>
											</span>
										))}
									</div>
									{tagsData.subtopics.length > 0 && (
										<div className="mt-3">
											<h4 className="mb-1.5 font-medium text-muted-foreground">
												Subtopics ({tagsData.subtopics.length})
											</h4>
											<div className="flex flex-wrap gap-1.5">
												{tagsData.subtopics.map((sub) => (
													<span
														key={sub.tag_slug}
														className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] text-primary"
													>
														{sub.label} ({sub.plan_count})
													</span>
												))}
											</div>
										</div>
									)}
									{tagsData.merge_suggestions.length > 0 && (
										<div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-2.5">
											<div className="font-medium text-warning">Merge suggestions</div>
											<ul className="mt-1 space-y-1 text-muted-foreground">
												{tagsData.merge_suggestions.map((m) => (
													<li key={`${m.from_slug}->${m.to_slug}`}>
														Merge <code>{m.from_slug}</code> into <code>{m.to_slug}</code> (
														{m.reason})
													</li>
												))}
											</ul>
										</div>
									)}
								</div>
							)}

							<div>
								<h3 className="mb-2 font-semibold text-foreground">
									Pending Proposals ({proposals.length})
								</h3>
								{proposals.length === 0 ? (
									<p className="text-muted-foreground">No pending tag proposals.</p>
								) : (
									<div className="divide-y divide-border rounded-lg border border-border">
										{proposals.map((prop) => (
											<div
												key={prop.proposal_id}
												className="flex flex-wrap items-center justify-between gap-2 p-2.5"
											>
												<div>
													<div className="font-medium text-foreground">
														{prop.label}{" "}
														<span className="font-mono text-[10px] text-muted-foreground">
															({prop.normalized_slug} · {prop.kind} · {prop.plan_count} plans)
														</span>
													</div>
													{prop.reason && (
														<div className="text-[11px] text-muted-foreground">{prop.reason}</div>
													)}
												</div>
												<div className="flex items-center gap-1.5">
													<button
														type="button"
														disabled={busyId === prop.proposal_id}
														onClick={() => void handleAction(prop, "approve")}
														className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
													>
														<IconCheck size={12} />
														Approve
													</button>
													<select
														aria-label={`Map ${prop.label} to existing tag`}
														value={mapTargets[prop.proposal_id] ?? allSlugs[0] ?? "coding"}
														onChange={(e) =>
															setMapTargets((prev) => ({
																...prev,
																[prop.proposal_id]: e.target.value,
															}))
														}
														className="rounded border border-border bg-background px-1.5 py-1 text-[11px]"
													>
														{allSlugs.map((slug) => (
															<option key={slug} value={slug}>
																{slug}
															</option>
														))}
													</select>
													<button
														type="button"
														disabled={busyId === prop.proposal_id}
														onClick={() => void handleAction(prop, "map")}
														className="rounded border border-border bg-card px-2 py-1 text-[11px] hover:bg-muted disabled:opacity-50"
													>
														Map
													</button>
													<button
														type="button"
														disabled={busyId === prop.proposal_id}
														onClick={() => void handleAction(prop, "reject")}
														className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1 text-[11px] text-destructive disabled:opacity-50"
													>
														Reject
													</button>
												</div>
											</div>
										))}
									</div>
								)}
							</div>
						</>
					)}
				</div>
			</div>
		</div>
	);
}
