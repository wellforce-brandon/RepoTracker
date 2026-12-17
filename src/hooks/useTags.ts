import { useCallback, useEffect, useState } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/drizzle-bridge";
import { tag, repoTag } from "@/db/schema";

export interface TagInfo {
	id: number;
	name: string;
	color: string;
}

export function useTags() {
	const [allTags, setAllTags] = useState<TagInfo[]>([]);

	const loadAllTags = useCallback(async () => {
		const rows = await db.select().from(tag);
		setAllTags(rows.map((r) => ({ id: r.id, name: r.name, color: r.color })));
	}, []);

	useEffect(() => {
		loadAllTags();
	}, [loadAllTags]);

	const createTag = useCallback(
		async (name: string, color = "#6b7280"): Promise<TagInfo> => {
			await db.insert(tag).values({ name, color });
			const inserted = await db
				.select()
				.from(tag)
				.where(eq(tag.name, name));
			if (!inserted[0]) throw new Error(`Failed to create tag: ${name}`);
			const newTag = { id: inserted[0].id, name: inserted[0].name, color: inserted[0].color };
			setAllTags((prev) => [...prev, newTag]);
			return newTag;
		},
		[],
	);

	const addTagToRepo = useCallback(
		async (repoId: number, tagId: number) => {
			await db.insert(repoTag).values({ repoId, tagId });
		},
		[],
	);

	const removeTagFromRepo = useCallback(
		async (repoId: number, tagId: number) => {
			await db
				.delete(repoTag)
				.where(and(eq(repoTag.repoId, repoId), eq(repoTag.tagId, tagId)));
		},
		[],
	);

	return { allTags, createTag, addTagToRepo, removeTagFromRepo, loadAllTags };
}
