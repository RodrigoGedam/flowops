import { execFileSync } from "node:child_process";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase } from "./client.js";
import { migrationsFolder } from "./migrate.js";
import { organizations } from "./schema/tables.js";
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
			"select to_regclass('public.organizations')::text as name",
		);

		expect(expected.length).toBeGreaterThan(0);
		expect(applied.rows.map((row) => row.hash)).toEqual(expected);
		expect(table.rows).toEqual([{ name: "organizations" }]);
	});

	it("creates the seven tables and drops the canary", async () => {
		const result = await database.pool.query<{ name: string }>(
			`select table_name as name from information_schema.tables
			where table_schema = 'public' and table_type = 'BASE TABLE'
			order by table_name`,
		);

		expect(result.rows.map((row) => row.name)).toEqual([
			"execution_steps",
			"executions",
			"jobs",
			"organizations",
			"step_attempts",
			"workflow_versions",
			"workflows",
		]);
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
			.insert(organizations)
			.values({ name: "Fictitious Organization" })
			.returning({ id: organizations.id });

		// O primeiro dígito do terceiro grupo é a versão do UUID.
		expect(rows[0]?.id).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
	});

	it("survives the loss of an idle connection with a single report", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const other = createDatabase(database.connectionString);
		try {
			// O fim da conexão que vai ficar parada no outro pool.
			const ended = new Promise<void>((resolve) => {
				other.pool.on("connect", (client) => {
					client.once("end", () => resolve());
				});
			});
			const backend = await other.pool.query<{ pid: number }>(
				"select pg_backend_pid() as pid",
			);
			// Derruba, pelo servidor, a conexão que ficou parada no outro pool.
			await database.pool.query("select pg_terminate_backend($1)", [
				backend.rows[0]?.pid,
			]);
			await ended;

			// Um só aviso: o do pool. O listener permanente da conexão é silencioso.
			expect(log.mock.calls).toEqual([
				["database: erro de conexão (código: 57P01)"],
			]);
			await expect(other.pool.query("select 1")).resolves.toBeDefined();
		} finally {
			await other.close();
			log.mockRestore();
		}
	});

	it("does not throw when a new connection emits an error on delivery", async () => {
		const other = createDatabase(database.connectionString);
		try {
			// No connect com callback, o pool entrega a conexão de forma síncrona, logo
			// depois de tirar dela o próprio listener de "error". Emitir aqui, antes de
			// qualquer consulta, testa esse intervalo.
			const threw = await new Promise<boolean>((resolve, reject) => {
				other.pool.connect((error, client, done) => {
					if (error || !client) {
						reject(error ?? new Error("no client"));
						return;
					}
					let thrown = false;
					try {
						client.emit(
							"error",
							new Error("fictitious delivery error"),
						);
					} catch {
						thrown = true;
					}
					done(true);
					resolve(thrown);
				});
			});

			expect(threw).toBe(false);
		} finally {
			await other.close();
		}
	});

	it("rejects a null name", async () => {
		// SQL direto: os tipos do Drizzle nem deixariam escrever este insert, e o
		// que se prova aqui é a regra do próprio banco. 23502 = not_null_violation.
		await expect(
			database.pool.query(
				"insert into organizations (name) values (null)",
			),
		).rejects.toMatchObject({ code: "23502", column: "name" });
	});
});
