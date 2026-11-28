import {
	appendFileSync,
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase, type DatabaseConnection } from "./client.js";
import {
	applyMigrations,
	MIGRATION_LOCK_KEY,
	migrationsFolder,
} from "./migrate.js";
import { startTestDatabase, type TestDatabase } from "./testing/index.js";

type Journal = {
	entries: {
		idx: number;
		version: string;
		when: number;
		tag: string;
		breakpoints: boolean;
	}[];
};

// Migrations fictícias acrescentadas às reais. "offset" é a distância, em
// milissegundos, até a última migration real.
type Extra = { tag: string; offset: number };
const older: Extra = { tag: "9001_older", offset: 1000 };
const newer: Extra = { tag: "9002_newer", offset: 2000 };

const realCount = (
	JSON.parse(
		readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"),
	) as Journal
).entries.length;

const folders: string[] = [];

// Copia as migrations reais e acrescenta as fictícias ao journal, na ordem dada.
function migrationsCopy(extras: Extra[] = []): string {
	const folder = mkdtempSync(join(tmpdir(), "flowops-migrations-"));
	folders.push(folder);
	cpSync(migrationsFolder, folder, { recursive: true });
	const journalPath = join(folder, "meta", "_journal.json");
	const journal = JSON.parse(readFileSync(journalPath, "utf8")) as Journal;
	const base = journal.entries.at(-1)?.when ?? 0;
	for (const { tag, offset } of extras) {
		writeFileSync(
			join(folder, `${tag}.sql`),
			`CREATE TABLE "t_${tag}" ("id" integer);\n`,
		);
		journal.entries.push({
			idx: journal.entries.length,
			version: "7",
			when: base + offset,
			tag,
			breakpoints: true,
		});
	}
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

describe("applyMigrations", () => {
	let server: TestDatabase;
	const opened: DatabaseConnection[] = [];

	beforeAll(async () => {
		server = await startTestDatabase();
	});

	afterAll(async () => {
		await Promise.all(opened.map((database) => database.close()));
		await server?.stop();
		for (const folder of folders) {
			rmSync(folder, { recursive: true, force: true });
		}
	});

	// Cada cenário usa um banco vazio próprio, dentro do mesmo contêiner.
	async function emptyDatabase(name: string): Promise<DatabaseConnection> {
		await server.pool.query(`create database "${name}"`);
		const url = new URL(server.connectionString);
		url.pathname = name;
		const database = createDatabase(url.toString());
		opened.push(database);
		return database;
	}

	async function history({ pool }: DatabaseConnection) {
		const result = await pool.query<{ hash: string; created_at: string }>(
			"select hash, created_at from drizzle.__drizzle_migrations order by id",
		);
		return result.rows;
	}

	async function exists({ pool }: DatabaseConnection, table: string) {
		const result = await pool.query<{ present: boolean }>(
			"select to_regclass($1) is not null as present",
			[table],
		);
		return result.rows[0]?.present;
	}

	// Verdadeiro se outra sessão consegue a trava agora, ou seja, ninguém a segura.
	// A conexão é nova: quem já tem a trava conseguiria pegá-la de novo.
	async function lockIsFree({ pool }: DatabaseConnection) {
		const probe = createDatabase(String(pool.options.connectionString));
		try {
			const result = await probe.pool.query<{ free: boolean }>(
				"select pg_try_advisory_lock($1) as free",
				[MIGRATION_LOCK_KEY],
			);
			return result.rows[0]?.free;
		} finally {
			// Encerrar a sessão devolve a trava obtida pela sondagem.
			await probe.close();
		}
	}

	it("accepts an applied prefix and applies the rest", async () => {
		const database = await emptyDatabase("prefix");
		await applyMigrations(database.pool);

		await applyMigrations(database.pool, migrationsCopy([older, newer]));

		expect(await history(database)).toHaveLength(realCount + 2);
		expect(await exists(database, "t_9001_older")).toBe(true);
		expect(await exists(database, "t_9002_newer")).toBe(true);
	});

	it("rejects an applied migration whose hash changed", async () => {
		const database = await emptyDatabase("changed_hash");
		await applyMigrations(database.pool);
		const before = await history(database);
		const folder = migrationsCopy([newer]);
		appendFileSync(
			join(folder, "0000_create_database_canary.sql"),
			"-- edited after being applied\n",
		);

		await expect(applyMigrations(database.pool, folder)).rejects.toThrow(
			"o hash da migration na posição 1",
		);
		expect(await history(database)).toEqual(before);
		expect(await exists(database, "t_9002_newer")).toBe(false);
		expect(await lockIsFree(database)).toBe(true);
	});

	it("rejects an older migration that arrives after a newer one", async () => {
		const database = await emptyDatabase("late_arrival");
		await applyMigrations(database.pool, migrationsCopy([newer]));
		const before = await history(database);

		// O journal está em ordem, mas a antiga ocupa a posição de uma já aplicada.
		await expect(
			applyMigrations(database.pool, migrationsCopy([older, newer])),
		).rejects.toThrow(`a data da migration na posição ${realCount + 1}`);
		expect(await history(database)).toEqual(before);
		expect(await exists(database, "t_9001_older")).toBe(false);
	});

	it("rejects a journal out of order before applying anything", async () => {
		const database = await emptyDatabase("out_of_order");

		await expect(
			applyMigrations(database.pool, migrationsCopy([newer, older])),
		).rejects.toThrow("journal fora de ordem");
		expect(await exists(database, "drizzle.__drizzle_migrations")).toBe(
			false,
		);
		expect(await exists(database, "database_canary")).toBe(false);
		expect(await lockIsFree(database)).toBe(true);
	});

	it("rejects a database ahead of the journal", async () => {
		const database = await emptyDatabase("ahead");
		await applyMigrations(database.pool, migrationsCopy([newer]));

		await expect(applyMigrations(database.pool)).rejects.toThrow(
			"o journal só",
		);
	});

	it("waits for the migration lock before doing anything", async () => {
		const database = await emptyDatabase("locked");
		const holder = await database.pool.connect();
		await holder.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
		const migration = applyMigrations(database.pool);
		try {
			// Espera o PostgreSQL mostrar alguém na fila da trava neste banco.
			await vi.waitFor(async () => {
				const waiting = await holder.query<{ count: number }>(
					`select count(*)::int as count from pg_locks
					where locktype = 'advisory' and not granted
					and database = (select oid from pg_database where datname = current_database())`,
				);
				expect(waiting.rows[0]?.count).toBe(1);
			});
			expect(await exists(database, "drizzle.__drizzle_migrations")).toBe(
				false,
			);
		} finally {
			await holder.query("select pg_advisory_unlock($1)", [
				MIGRATION_LOCK_KEY,
			]);
			holder.release();
		}

		await migration;
		expect(await history(database)).toHaveLength(realCount);
		expect(await lockIsFree(database)).toBe(true);
	});

	it("applies each migration once when runs overlap", async () => {
		const database = await emptyDatabase("overlap");
		const folder = migrationsCopy([older, newer]);

		await Promise.all([
			applyMigrations(database.pool, folder),
			applyMigrations(database.pool, folder),
			applyMigrations(database.pool, folder),
		]);

		expect(await history(database)).toHaveLength(realCount + 2);
	});
});
