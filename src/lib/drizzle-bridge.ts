import Database from "@tauri-apps/plugin-sql";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "@/db/schema";

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
	if (!dbPromise) {
		dbPromise = Database.load("sqlite:repotracker.db");
	}
	return dbPromise;
}

const db = drizzle(
	async (sql, params, method) => {
		const database = await getDb();

		if (method === "all" || method === "get") {
			const rows = await database.select<Record<string, unknown>[]>(sql, params as unknown[]);
			return { rows: rows ?? [] };
		}

		// "run" method
		await database.execute(sql, params as unknown[]);
		return { rows: [] };
	},
	{ schema },
);

export { db, getDb };
