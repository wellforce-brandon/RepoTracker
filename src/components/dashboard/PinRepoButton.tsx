import { IconStar, IconStarFilled } from "@tabler/icons-react";
import { cn } from "@/lib/cn";

interface PinRepoButtonProps {
	pinned: boolean;
	repoName: string;
	size?: number;
	onToggle: () => void;
	className?: string;
}

export function PinRepoButton({
	pinned,
	repoName,
	size = 15,
	onToggle,
	className,
}: PinRepoButtonProps) {
	return (
		<button
			type="button"
			aria-pressed={pinned}
			aria-label={pinned ? `Unpin ${repoName}` : `Pin ${repoName} to top`}
			title={pinned ? "Unpin repository" : "Pin repository to top"}
			onClick={(e) => {
				e.stopPropagation();
				onToggle();
			}}
			className={cn(
				"inline-flex shrink-0 items-center justify-center rounded p-0.5 transition-colors hover:bg-muted",
				pinned ? "text-warning" : "text-muted-foreground/50 hover:text-warning",
				className,
			)}
		>
			{pinned ? <IconStarFilled size={size} /> : <IconStar size={size} />}
		</button>
	);
}
