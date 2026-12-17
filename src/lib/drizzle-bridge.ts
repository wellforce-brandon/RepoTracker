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
			if (!rows || rows.length === 0) return { rows: [] };

			// tauri-plugin-sql returns objects {col: value}, but Drizzle
			// sqlite-proxy mapResultRow expects arrays indexed by column position.
			// Convert each row object to an array preserving column order.
			const firstRow = rows[0];
			if (!firstRow) return { rows: [] };
			const columns = Object.keys(firstRow);
			const arrayRows = rows.map((row) => columns.map((col) => row[col]));
			return { rows: arrayRows };
		}

		// "run" method
		await database.execute(sql, params as unknown[]);
		return { rows: [] };
	},
	{ schema },
);

export { db, getDb };
