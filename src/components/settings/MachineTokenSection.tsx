import { IconKey, IconTrash } from "@tabler/icons-react";
import { useId } from "react";

interface MachineTokenSectionProps {
	tokenBadge: string;
	tokenInput: string;
	onTokenInputChange: (value: string) => void;
	onSaveToken: () => void;
	onClearToken: () => void;
}

export function MachineTokenSection({
	tokenBadge,
	tokenInput,
	onTokenInputChange,
	onSaveToken,
	onClearToken,
}: MachineTokenSectionProps) {
	const tokenId = useId();
	return (
		<div className="border-t border-border pt-4">
			<div className="mb-1 flex items-center justify-between">
				<label htmlFor={tokenId} className="text-sm font-medium">
					Machine Bearer Token
				</label>
				<span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
					<IconKey size={12} />
					{tokenBadge}
				</span>
			</div>
			<div className="flex items-center gap-2">
				<input
					id={tokenId}
					type="password"
					value={tokenInput}
					onChange={(e) => onTokenInputChange(e.target.value)}
					placeholder="Paste bearer token to store in keychain..."
					className="flex-1 rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary"
				/>
				<button
					type="button"
					onClick={onSaveToken}
					disabled={!tokenInput.trim()}
					className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
				>
					Save Token
				</button>
				<button
					type="button"
					onClick={onClearToken}
					className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
					title="Clear token from keychain"
				>
					<IconTrash size={14} />
					Clear
				</button>
			</div>
		</div>
	);
}
