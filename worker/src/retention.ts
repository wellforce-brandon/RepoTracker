import { toInt } from "./db";

const DAY_SECS = 86400;
const KEEP_ALL_DAYS = 14;
const KEEP_DAILY_DAYS = 90;

interface SnapshotRow {
	snapshot_id: string;
	machine_id: string;
	received_at: unknown;
	completed: unknown;
}

export async function applyRetention(
	db: D1Database,
	nowSecs: number,
): Promise<{ deletedSnapshots: number }> {
	const cutoffAll = nowSecs - KEEP_ALL_DAYS * DAY_SECS;
	const cutoffDaily = nowSecs - KEEP_DAILY_DAYS * DAY_SECS;

	// 1. Delete everything older than 90 days
	const oldSnaps = await db
		.prepare("SELECT snapshot_id FROM snapshots WHERE received_at < CAST(?1 AS INTEGER)")
		.bind(cutoffDaily)
		.all<{ snapshot_id: string }>();

	// 2. For 14..90 days, keep only the newest snapshot per (machine_id, UTC day)
	const midSnaps = await db
		.prepare(
			`SELECT snapshot_id, machine_id, received_at, completed
       FROM snapshots
       WHERE received_at >= CAST(?1 AS INTEGER) AND received_at < CAST(?2 AS INTEGER)
       ORDER BY machine_id ASC, completed DESC, received_at DESC`,
		)
		.bind(cutoffDaily, cutoffAll)
		.all<SnapshotRow>();

	const seenMachineDays = new Set<string>();
	const toDelete = new Set<string>(oldSnaps.results.map((r) => r.snapshot_id));

	for (const row of midSnaps.results) {
		const ts = toInt(row.received_at);
		const utcDay = Math.floor(ts / DAY_SECS);
		const bucketKey = `${row.machine_id}:${utcDay}`;
		if (seenMachineDays.has(bucketKey)) {
			toDelete.add(row.snapshot_id);
		} else {
			seenMachineDays.add(bucketKey);
		}
	}

	const ids = Array.from(toDelete);
	if (ids.length === 0) {
		return { deletedSnapshots: 0 };
	}

	// Batch deletes in chunks of 25 snapshots (50 SQL statements) to avoid D1 batch limits.
	const CHUNK_SIZE = 25;
	for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
		const chunk = ids.slice(i, i + CHUNK_SIZE);
		const stmts: D1PreparedStatement[] = [];
		for (const snapshotId of chunk) {
			stmts.push(
				db.prepare("DELETE FROM repo_snapshots WHERE snapshot_id = ?1").bind(snapshotId),
				db.prepare("DELETE FROM snapshots WHERE snapshot_id = ?1").bind(snapshotId),
			);
		}
		await db.batch(stmts);
	}

	return { deletedSnapshots: ids.length };
}
