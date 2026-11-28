import { execFileSync } from "node:child_process";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase } from "./client.js";
import { migrationsFolder } from "./migrate.js";
import { databaseCanary } from "./schema.js";
import { startTestDatabase, type TestDatabase } from "./testing/index.js";

describe("database", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		// Se o beforeAll falhar, não há banco para parar.
		await database?.stop();
	});

	it("applies every versioned migration", async () => {
		const expected = readMigrationFiles({ migrationsFolder }).map(
			(migration) => migration.hash,
		);
		const applied = await database.pool.query<{ hash: string }>(
			"select hash from drizzle.__drizzle_migrations order by id",
		);
		const table = await database.pool.query<{ name: string | null }>(
			"select to_regclass('public.database_canary')::text as name",
		);

		expect(expected.length).toBeGreaterThan(0);
		expect(applied.rows.map((row) => row.hash)).toEqual(expected);
		expect(table.rows).toEqual([{ name: "database_canary" }]);
	});

	it("publishes the port on the loopback address only", () => {
		// Pergunta ao próprio Docker o que ficou publicado.
		const output = execFileSync(
			"docker",
			[
				"inspect",
				"--format",
				"{{json .NetworkSettings.Ports}}",
				database.containerId,
			],
			{ encoding: "utf8" },
		);
		const ports = JSON.parse(output) as Record<
			string,
			{ HostIp: string; HostPort: string }[] | null
		>;
		const published = Object.values(ports).flatMap(
			(bindings) => bindings ?? [],
		);
		const url = new URL(database.connectionString);

		expect(published).toEqual([
			{ HostIp: "127.0.0.1", HostPort: url.port },
		]);
		expect(url.hostname).toBe("127.0.0.1");
		// Compara como booleano para uma falha não imprimir a senha.
		expect(/^[0-9a-f]{48}$/.test(url.password)).toBe(true);
	});

	it("generates a version 7 UUID when the id is omitted", async () => {
		const rows = await database.db
			.insert(databaseCanary)
			.values({ label: "fictitious label" })
			.returning({ id: databaseCanary.id });

		// O primeiro dígito do terceiro grupo é a versão do UUID.
		expect(rows[0]?.id).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
	});

	it("survives the loss of an idle connection", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const other = createDatabase(database.connectionString);
		try {
			const backend = await other.pool.query<{ pid: number }>(
				"select pg_backend_pid() as pid",
			);
			// Derruba, pelo servidor, a conexão que ficou parada no outro pool.
			await database.pool.query("select pg_terminate_backend($1)", [
				backend.rows[0]?.pid,
			]);

			await vi.waitFor(() => {
				expect(log).toHaveBeenCalledWith(
					"database: erro de conexão (código: 57P01)",
				);
			});
			await expect(other.pool.query("select 1")).resolves.toBeDefined();
		} finally {
			await other.close();
			log.mockRestore();
		}
	});

	it("rejects a null label", async () => {
		// SQL direto: os tipos do Drizzle nem deixariam escrever este insert, e o
		// que se prova aqui é a regra do próprio banco. 23502 = not_null_violation.
		await expect(
			database.pool.query(
				"insert into database_canary (label) values (null)",
			),
		).rejects.toMatchObject({ code: "23502", column: "label" });
	});
});
