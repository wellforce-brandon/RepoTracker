import { eq } from "drizzle-orm";
import { remoteCache } from "@/db/schema";
import { db } from "@/lib/drizzle-bridge";

export async function saveRemoteCache(cacheKey: string, payload: unknown): Promise<void> {
	const nowSecs = Math.floor(Date.now() / 1000);
	const payloadJson = JSON.stringify(payload);
	await db
		.insert(remoteCache)
		.values({ cacheKey, payloadJson, fetchedAt: nowSecs })
		.onConflictDoUpdate({
			target: remoteCache.cacheKey,
			set: { payloadJson, fetchedAt: nowSecs },
		});
}

export async function readRemoteCache<T>(
	cacheKey: string,
	guard: (v: unknown) => v is T,
): Promise<{ data: T; fetchedAt: number } | null> {
	try {
		const rows = await db.select().from(remoteCache).where(eq(remoteCache.cacheKey, cacheKey));
		const row = rows[0];
		if (!row) return null;
		const parsed: unknown = JSON.parse(row.payloadJson);
		if (!guard(parsed)) return null;
		return { data: parsed, fetchedAt: row.fetchedAt };
	} catch {
		return null;
	}
}
