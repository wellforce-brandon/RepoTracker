import { useCallback, useEffect, useState } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/lib/drizzle-bridge";
import { userMeta } from "@/db/schema";

export function useNotes(repoId: number | null) {
	const [notes, setNotes] = useState("");

	const loadNotes = useCallback(async () => {
		if (!repoId) return;
		const rows = await db
			.select()
			.from(userMeta)
			.where(eq(userMeta.repoId, repoId));
		setNotes(rows[0]?.notes ?? "");
	}, [repoId]);

	useEffect(() => {
		loadNotes();
	}, [loadNotes]);

	const saveNotes = useCallback(
		async (text: string) => {
			if (!repoId) return;
			const existing = await db
				.select()
				.from(userMeta)
				.where(eq(userMeta.repoId, repoId));

			if (existing[0]) {
				await db
					.update(userMeta)
					.set({ notes: text })
					.where(eq(userMeta.repoId, repoId));
			} else {
				await db.insert(userMeta).values({
					repoId,
					notes: text,
				});
			}
			setNotes(text);
		},
		[repoId],
	);

	return { notes, setNotes, saveNotes };
}
