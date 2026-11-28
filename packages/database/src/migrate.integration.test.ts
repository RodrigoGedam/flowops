import {
	appendFileSync,
	cpSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PoolClient } from "pg";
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
type Extra = { tag: string; offset: number; sql?: string };
const older: Extra = { tag: "9001_older", offset: 1000 };
const newer: Extra = { tag: "9002_newer", offset: 2000 };
const firstFile = "0000_create_database_canary.sql";
// Trava usada só pelos testes, para parar uma migration no meio.
const PAUSE_KEY = 9001;
const changedDuringRun = "os arquivos mudaram durante a execução";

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
	for (const { tag, offset, sql } of extras) {
		writeFileSync(
			join(folder, `${tag}.sql`),
			sql ?? `CREATE TABLE "t_${tag}" ("id" integer);\n`,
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

// Segura um bloqueio numa conexão própria enquanto "work" roda. A conexão sempre
// volta ao pool; se a liberação falhar, ela é descartada, o que solta o bloqueio.
async function holding(
	{ pool }: DatabaseConnection,
	acquire: string,
	free: string,
	work: (holder: PoolClient) => Promise<void>,
): Promise<void> {
	const holder = await pool.connect();
	try {
		await holder.query(acquire);
		await work(holder);
	} finally {
		let failure: Error | undefined;
		try {
			await holder.query(free);
		} catch (error) {
			failure = error instanceof Error ? error : new Error("not freed");
		}
		holder.release(failure);
	}
}

function holdingAdvisoryLock(
	database: DatabaseConnection,
	key: number,
	work: (holder: PoolClient) => Promise<void>,
): Promise<void> {
	return holding(
		database,
		`select pg_advisory_lock(${key})`,
		`select pg_advisory_unlock(${key})`,
		work,
	);
}

// Espera o PostgreSQL mostrar alguém na fila de um bloqueio deste banco.
async function waitUntilBlocked(
	holder: PoolClient,
	lockType: "advisory" | "relation",
): Promise<void> {
	await vi.waitFor(
		async () => {
			const waiting = await holder.query<{ count: number }>(
				`select count(*)::int as count from pg_locks
				where locktype = $1 and not granted
				and database = (select oid from pg_database where datname = current_database())`,
				[lockType],
			);
			expect(waiting.rows[0]?.count).toBe(1);
		},
		{ timeout: 10_000 },
	);
}

// Observa o fim da execução desde já, para uma falha não ficar sem tratamento.
function outcomeOf(run: Promise<void>): Promise<string> {
	return run.then(
		() => "applied",
		(error: unknown) => String(error),
	);
}

describe("applyMigrations", () => {
	let server: TestDatabase;
	const opened: DatabaseConnection[] = [];

	beforeAll(async () => {
		server = await startTestDatabase();
	});

	afterAll(async () => {
		// allSettled: cada limpeza é tentada mesmo que uma anterior tenha falhado.
		const closed = await Promise.allSettled(
			opened.map((database) => database.close()),
		);
		const stopped = await Promise.allSettled([server?.stop()]);
		const removed = await Promise.allSettled(
			folders.map((folder) =>
				rm(folder, { recursive: true, force: true }),
			),
		);
		expect(
			[...closed, ...stopped, ...removed].filter(
				(result) => result.status === "rejected",
			),
		).toEqual([]);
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
			join(folder, firstFile),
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
		let outcome: Promise<string> | undefined;

		await holdingAdvisoryLock(
			database,
			MIGRATION_LOCK_KEY,
			async (holder) => {
				outcome = outcomeOf(applyMigrations(database.pool));
				await waitUntilBlocked(holder, "advisory");
				expect(
					await exists(database, "drizzle.__drizzle_migrations"),
				).toBe(false);
			},
		);

		expect(await outcome).toBe("applied");
		expect(await history(database)).toHaveLength(realCount);
		expect(await lockIsFree(database)).toBe(true);
	});

	it("reads the files only after getting the lock", async () => {
		const database = await emptyDatabase("changed_while_waiting");
		await applyMigrations(database.pool);
		const folder = migrationsCopy();
		let outcome: Promise<string> | undefined;

		await holdingAdvisoryLock(
			database,
			MIGRATION_LOCK_KEY,
			async (holder) => {
				outcome = outcomeOf(applyMigrations(database.pool, folder));
				await waitUntilBlocked(holder, "advisory");
				appendFileSync(
					join(folder, firstFile),
					"-- changed while waiting\n",
				);
			},
		);

		expect(await outcome).toContain("o hash da migration na posição 1");
	});

	it("reports a file that changes after the validation", async () => {
		const database = await emptyDatabase("changed_before_apply");
		await applyMigrations(database.pool);
		const folder = migrationsCopy([newer]);
		let outcome: Promise<string> | undefined;

		// Travar a tabela de controle para a execução no meio da validação, depois
		// de os arquivos terem sido lidos e antes de o Drizzle os reler.
		await holding(
			database,
			"begin; lock table drizzle.__drizzle_migrations in access exclusive mode",
			"rollback",
			async (holder) => {
				outcome = outcomeOf(applyMigrations(database.pool, folder));
				await waitUntilBlocked(holder, "relation");
				writeFileSync(
					join(folder, `${newer.tag}.sql`),
					'CREATE TABLE "t_swapped" ("id" integer);\n',
				);
			},
		);

		expect(await outcome).toContain(changedDuringRun);
		// O disco e o banco concordam; só a versão validada revela a troca.
		expect(await exists(database, "t_swapped")).toBe(true);
		expect(await lockIsFree(database)).toBe(true);
	});

	it("reports a file that changes while the migration runs", async () => {
		const database = await emptyDatabase("changed_during_apply");
		// Esta migration espera uma trava do teste, já com os arquivos lidos.
		const folder = migrationsCopy([
			{ ...newer, sql: `SELECT pg_advisory_xact_lock(${PAUSE_KEY});\n` },
		]);
		let outcome: Promise<string> | undefined;

		await holdingAdvisoryLock(database, PAUSE_KEY, async (holder) => {
			outcome = outcomeOf(applyMigrations(database.pool, folder));
			await waitUntilBlocked(holder, "advisory");
			appendFileSync(
				join(folder, firstFile),
				"-- changed while running\n",
			);
		});

		expect(await outcome).toContain(changedDuringRun);
		expect(await history(database)).toHaveLength(realCount + 1);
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
