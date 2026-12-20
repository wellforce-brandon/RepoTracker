import { IconCheck, IconClock, IconSquare } from "@tabler/icons-react";
import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/cn";
import {
	type InlineToken,
	type MarkdownBlock,
	parseFrontmatter,
	parseInlineMarkdown,
	parseMarkdownBlocks,
} from "@/lib/markdown";
import { openT3Link } from "@/lib/tauri-t3";

interface MarkdownViewProps {
	content: string;
	className?: string;
	highlightAnchorId?: string | null;
}

function renderInline(tokens: InlineToken[], keyPrefix: string) {
	return tokens.map((token, idx) => {
		const key = `${keyPrefix}-${idx}`;
		switch (token.type) {
			case "code":
				return (
					<code
						key={key}
						className="rounded border border-[var(--line)] bg-[var(--well)] px-1 py-0.5 font-mono text-[0.88em] text-[var(--text)]"
					>
						{token.text}
					</code>
				);
			case "bold":
				return (
					<strong key={key} className="font-semibold text-[var(--text)]">
						{token.text}
					</strong>
				);
			case "italic":
				return (
					<em key={key} className="italic">
						{token.text}
					</em>
				);
			case "strike":
				return (
					<del key={key} className="text-[var(--text-3)] line-through">
						{token.text}
					</del>
				);
			case "link":
				return (
					<button
						key={key}
						type="button"
						onClick={() => void openT3Link(token.href)}
						className="inline cursor-pointer font-medium text-[var(--accent-ink)] underline decoration-[var(--accent-dim)] underline-offset-2 hover:opacity-85"
					>
						{token.label}
					</button>
				);
			default:
				return <span key={key}>{token.text}</span>;
		}
	});
}

function renderBlock(block: MarkdownBlock, highlightAnchorId?: string | null) {
	const key = block.id;
	switch (block.type) {
		case "heading": {
			const content = renderInline(parseInlineMarkdown(block.text), key);
			const isHighlighted = Boolean(highlightAnchorId && block.anchorId === highlightAnchorId);
			const highlightClass = isHighlighted
				? "rounded bg-[var(--accent)]/15 px-1.5 ring-1 ring-[var(--accent)]/50 transition-colors"
				: undefined;
			if (block.level === 1) {
				return (
					<h1
						key={key}
						id={block.anchorId}
						className={cn(
							"rt-display mt-5 mb-2 border-b border-[var(--line)] pb-1.5 text-[28px] leading-tight text-[var(--text)] first:mt-0",
							highlightClass,
						)}
					>
						{content}
					</h1>
				);
			}
			if (block.level === 2) {
				return (
					<h2
						key={key}
						id={block.anchorId}
						className={cn(
							"mt-5 mb-2 border-b border-[var(--line)] pb-1 text-base font-semibold text-[var(--text)] first:mt-0",
							highlightClass,
						)}
					>
						{content}
					</h2>
				);
			}
			if (block.level === 3) {
				return (
					<h3
						key={key}
						id={block.anchorId}
						className={cn("mt-4 mb-1.5 text-sm font-semibold text-[var(--text)]", highlightClass)}
					>
						{content}
					</h3>
				);
			}
			return (
				<h4
					key={key}
					id={block.anchorId}
					className={cn(
						"mt-3 mb-1 text-xs font-semibold tracking-wide uppercase text-[var(--text-2)]",
						highlightClass,
					)}
				>
					{content}
				</h4>
			);
		}
		case "hr":
			return <hr key={key} className="my-4 border-[var(--line)]" />;
		case "code":
			return (
				<div
					key={key}
					className="my-3 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--well)]"
				>
					{block.lang && (
						<div className="border-b border-[var(--line)] bg-[var(--panel)] px-3 py-1 font-mono text-[10px] uppercase text-[var(--text-3)]">
							{block.lang}
						</div>
					)}
					<pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-[var(--text)]">
						<code>{block.code}</code>
					</pre>
				</div>
			);
		case "blockquote":
			return (
				<blockquote
					key={key}
					className="my-3 border-l-2 border-[var(--accent)] bg-[var(--well)]/60 py-1.5 pr-3 pl-3.5 text-xs leading-relaxed text-[var(--text-2)]"
				>
					{block.lines.map((line, lIdx) => (
						<p key={line.id} className={lIdx > 0 ? "mt-1" : undefined}>
							{renderInline(parseInlineMarkdown(line.text), line.id)}
						</p>
					))}
				</blockquote>
			);
		case "table":
			return (
				<div
					key={key}
					className="my-3 overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--panel)]"
				>
					<table className="w-full border-collapse text-left text-xs">
						<thead>
							<tr className="border-b border-[var(--line)] bg-[var(--well)]">
								{block.headers.map((header) => (
									<th key={header.id} className="px-3 py-1.5 font-semibold text-[var(--text)]">
										{renderInline(parseInlineMarkdown(header.text), header.id)}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{block.rows.map((row) => (
								<tr key={row.id} className="border-b border-[var(--line)] last:border-0">
									{row.cells.map((cell) => (
										<td key={cell.id} className="px-3 py-1.5 align-top text-[var(--text-2)]">
											{renderInline(parseInlineMarkdown(cell.text), cell.id)}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			);
		case "list": {
			const ListTag = block.ordered ? "ol" : "ul";
			return (
				<ListTag
					key={key}
					className={cn(
						"my-2 space-y-1 text-[13px] leading-relaxed text-[var(--text-2)]",
						block.ordered ? "list-decimal pl-5" : "pl-1",
					)}
				>
					{block.items.map((item) => {
						const indentClass =
							item.depth >= 3
								? "ml-12"
								: item.depth === 2
									? "ml-8"
									: item.depth === 1
										? "ml-4"
										: "";
						if (item.checkbox) {
							return (
								<li key={item.id} className={cn("flex list-none items-start gap-2", indentClass)}>
									{item.checkbox === "done" ? (
										<IconCheck size={14} className="mt-1 shrink-0 text-[var(--success)]" />
									) : item.checkbox === "partial" ? (
										<IconClock size={14} className="mt-1 shrink-0 text-[var(--warning)]" />
									) : (
										<IconSquare size={14} className="mt-1 shrink-0 text-[var(--text-3)]" />
									)}
									<span
										className={cn(item.checkbox === "done" && "text-[var(--text-3)] line-through")}
									>
										{renderInline(parseInlineMarkdown(item.text), item.id)}
									</span>
								</li>
							);
						}
						return (
							<li key={item.id} className={cn(!block.ordered && "ml-4 list-disc", indentClass)}>
								{renderInline(parseInlineMarkdown(item.text), item.id)}
							</li>
						);
					})}
				</ListTag>
			);
		}
		case "paragraph":
			return (
				<p key={key} className="my-2 text-[13px] leading-relaxed text-[var(--text-2)]">
					{renderInline(parseInlineMarkdown(block.text), key)}
				</p>
			);
	}
}

export function MarkdownView({ content, className, highlightAnchorId }: MarkdownViewProps) {
	const containerRef = useRef<HTMLDivElement | null>(null);
	const { frontmatter, blocks } = useMemo(() => {
		const parsed = parseFrontmatter(content);
		return {
			frontmatter: parsed.frontmatter,
			blocks: parseMarkdownBlocks(parsed.body),
		};
	}, [content]);

	useEffect(() => {
		if (!highlightAnchorId || !containerRef.current) return;
		const target = containerRef.current.querySelector<HTMLElement>(
			`[id="${CSS.escape(highlightAnchorId)}"]`,
		);
		target?.scrollIntoView({ behavior: "smooth", block: "start" });
	}, [highlightAnchorId]);

	return (
		<div ref={containerRef} className={cn("space-y-1", className)}>
			{frontmatter.length > 0 && (
				<div className="rt-sunken mb-4 flex flex-wrap gap-x-4 gap-y-1.5 px-3 py-2 text-xs">
					{frontmatter.map((entry) => (
						<div key={entry.key} className="flex items-center gap-1.5">
							<span className="font-mono text-[10.5px] uppercase text-[var(--text-3)]">
								{entry.key}:
							</span>
							<span className="font-mono text-[11px] font-medium text-[var(--text)]">
								{entry.value || "(empty)"}
							</span>
						</div>
					))}
				</div>
			)}
			{blocks.map((block) => renderBlock(block, highlightAnchorId))}
		</div>
	);
}
