import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";

class ShimPreparedStatement {
	private readonly db: DatabaseSync;
	private readonly sql: string;
	private params: SQLInputValue[] = [];

	constructor(db: DatabaseSync, sql: string) {
		this.db = db;
		this.sql = sql;
	}

	bind(...values: unknown[]): D1PreparedStatement {
		this.params = values.map((v) => {
			if (v === undefined || v === null) return null;
			if (typeof v === "boolean") return v ? 1 : 0;
			if (typeof v === "number" || typeof v === "string") return v;
			return JSON.stringify(v);
		});
		return this as unknown as D1PreparedStatement;
	}

	async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
		const stmt = this.db.prepare(this.sql);
		const row = stmt.get(...this.params) as Record<string, unknown> | undefined;
		if (!row) return null;
		if (colName) return (row[colName] as T) ?? null;
		return row as T;
	}

	async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
		const stmt = this.db.prepare(this.sql);
		const info = stmt.run(...this.params);
		return {
			results: [],
			success: true,
			meta: {
				duration: 1,
				size_after: 0,
				rows_read: 0,
				rows_written: Number(info.changes ?? 0),
				last_row_id: Number(info.lastInsertRowid ?? 0),
				changed_db: Number(info.changes ?? 0) > 0,
				changes: Number(info.changes ?? 0),
			},
		};
	}

	async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
		const stmt = this.db.prepare(this.sql);
		const rows = stmt.all(...this.params) as T[];
		return {
			results: rows,
			success: true,
			meta: {
				duration: 1,
				size_after: 0,
				rows_read: rows.length,
				rows_written: 0,
				last_row_id: 0,
				changed_db: false,
				changes: 0,
			},
		};
	}

	async raw<T = unknown[]>(): Promise<T[]> {
		const rows = await this.all<Record<string, unknown>>();
		return rows.results.map((r) => Object.values(r)) as T[];
	}

	execInternal(): D1Result {
		const stmt = this.db.prepare(this.sql);
		const info = stmt.run(...this.params);
		return {
			results: [],
			success: true,
			meta: {
				duration: 1,
				size_after: 0,
				rows_read: 0,
				rows_written: Number(info.changes ?? 0),
				last_row_id: Number(info.lastInsertRowid ?? 0),
				changed_db: Number(info.changes ?? 0) > 0,
				changes: Number(info.changes ?? 0),
			},
		};
	}
}

export class TestD1Database {
	readonly sqlite: DatabaseSync;

	constructor() {
		this.sqlite = new DatabaseSync(":memory:");
		const here = path.dirname(fileURLToPath(import.meta.url));
		const migrationsDir = path.resolve(here, "..", "migrations");
		const files = fs
			.readdirSync(migrationsDir)
			.filter((name) => name.endsWith(".sql"))
			.sort((a, b) => a.localeCompare(b));
		for (const file of files) {
			const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
			this.sqlite.exec(sql);
		}
	}

	prepare(query: string): D1PreparedStatement {
		return new ShimPreparedStatement(this.sqlite, query) as unknown as D1PreparedStatement;
	}

	async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
		this.sqlite.exec("BEGIN");
		try {
			const results: D1Result<T>[] = [];
			for (const stmt of statements) {
				const s = stmt as unknown as ShimPreparedStatement;
				results.push(s.execInternal() as D1Result<T>);
			}
			this.sqlite.exec("COMMIT");
			return results;
		} catch (err) {
			this.sqlite.exec("ROLLBACK");
			throw err;
		}
	}

	async exec(query: string): Promise<D1ExecResult> {
		this.sqlite.exec(query);
		return { count: 1, duration: 1 };
	}

	async dump(): Promise<ArrayBuffer> {
		return new ArrayBuffer(0);
	}
}

export function createTestD1(): TestD1Database & D1Database {
	return new TestD1Database() as unknown as TestD1Database & D1Database;
}
