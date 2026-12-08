import {
	appendFileSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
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
import { closeWithin } from "./testing/close-within.js";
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
const recordMismatch = "o banco não confere com as migrations validadas";
// Quanto um teste espera a execução parar num bloqueio.
const BLOCK_WAIT_MS = 10_000;
// O limite do teste cobre a espera e sobra para liberar o bloqueio e terminar;
// com o limite padrão, o teste poderia ser abandonado ainda segurando a trava.
const lockTest = { timeout: BLOCK_WAIT_MS + 20_000 };

const realCount = (
	JSON.parse(
		readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"),
	) as Journal
).entries.length;

const folders: string[] = [];

// Cria um link simbólico (ou junção, para pastas, que o Windows permite sem
// privilégio). Um arquivo exige privilégio no Windows (EPERM): nesse caso o teste
// é pulado ali, com o motivo registrado, e roda no CI (Linux).
function linkOrSkip(
	target: string,
	path: string,
	skip: (reason: string) => void,
	type: "file" | "junction" = "file",
): void {
	try {
		symlinkSync(target, path, type);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EPERM") {
			throw error;
		}
		skip(
			"link simbólico de arquivo sem privilégio no Windows; roda no CI (Linux)",
		);
	}
}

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

// Copia as migrations reais e deixa no journal só as `count` primeiras: um banco
// migrado com ela fica no ponto em que estava antes das seguintes.
function migrationsUpTo(count: number): string {
	const folder = migrationsCopy();
	const journal = readJournal(folder);
	journal.entries = journal.entries.slice(0, count);
	writeFileSync(
		join(folder, "meta", "_journal.json"),
		JSON.stringify(journal),
	);
	return folder;
}

function readJournal(folder: string): Journal {
	return JSON.parse(
		readFileSync(join(folder, "meta", "_journal.json"), "utf8"),
	) as Journal;
}

// Muda somente a data de uma entrada do journal.
function shiftDate(folder: string, index: number, by: number): void {
	const journal = readJournal(folder);
	const entry = journal.entries[index];
	if (!entry) {
		throw new Error("entrada inexistente no journal");
	}
	entry.when += by;
	writeFileSync(
		join(folder, "meta", "_journal.json"),
		JSON.stringify(journal),
	);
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
		{ timeout: BLOCK_WAIT_MS },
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
			// Cada pool tem um prazo: um que não encerre não impede o resto.
			opened.map((database) => closeWithin(database.close)),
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

	// Verdadeiro se nenhuma tabela das migrations reais existe: nem a canária, criada
	// pela 0000, nem `organizations`, criada pela 0001. Conferir só uma delas deixaria
	// passar uma 0000 aplicada pela metade (ou só a 0001).
	async function noMigratedTables(database: DatabaseConnection) {
		const canary = await exists(database, "public.database_canary");
		const organizations = await exists(database, "public.organizations");
		return canary === false && organizations === false;
	}

	// Verdadeiro se outra sessão consegue a trava agora, ou seja, ninguém a segura.
	// A conexão é nova: quem já tem a trava conseguiria pegá-la de novo.
	async function lockIsFree({ pool }: DatabaseConnection) {
		// O pool não guarda a URL; a sondagem remonta a mesma conexão.
		const { host, port, user, password, database } =
			pool.options as unknown as Record<string, string>;
		const probe = createDatabase(
			`postgres://${String(user)}:${String(password)}@${String(host)}:${String(port)}/${String(database)}`,
		);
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

	// 2.4a: a 0003 cria `jobs` e troca o índice de `execution_steps` por uma única
	// de três colunas. Num banco que já tem etapas, ela aplica sem perder linha.
	it("applies 0003 over a database at 0002 that has steps", async () => {
		const database = await emptyDatabase("upgrade_0003");
		await applyMigrations(database.pool, migrationsUpTo(3));
		expect(await history(database)).toHaveLength(3);
		expect(await exists(database, "public.jobs")).toBe(false);

		const { pool } = database;
		const insert = async (query: string, params: unknown[] = []) => {
			const result = await pool.query<{ id: string }>(query, params);
			const id = result.rows[0]?.id;
			if (id === undefined) throw new Error("insert returned no id");
			return id;
		};
		const org = await insert(
			"insert into organizations (name) values ('Fictitious Org') returning id",
		);
		const workflow = await insert(
			`insert into workflows (organization_id, name, draft_graph, draft_layout)
			values ($1, 'Fictitious workflow', '{}', '{}') returning id`,
			[org],
		);
		const version = await insert(
			`insert into workflow_versions (organization_id, workflow_id, number, graph)
			values ($1, $2, 1, '{}') returning id`,
			[org, workflow],
		);
		for (let i = 0; i < 2; i++) {
			const execution = await insert(
				`insert into executions (organization_id, workflow_id, version_id, status, trigger_kind, input)
				values ($1, $2, $3, 'queued', 'manual', 'null') returning id`,
				[org, workflow, version],
			);
			for (const node of ["t", "is_priority", "set_priority"])
				await insert(
					`insert into execution_steps (organization_id, execution_id, node_id, status)
					values ($1, $2, $3, 'queued') returning id`,
					[org, execution, node],
				);
		}
		// Só as colunas que existiam na 0002: as migrations seguintes podem acrescentar
		// outras (a 0005, da 2.5b, acrescenta `error_field` e `error_path`).
		const steps = async () =>
			(
				await pool.query<{ row: string }>(
					`select row(s.id, s.created_at, s.organization_id, s.execution_id,
						s.node_id, s.status, s.skip_reason, s.output, s.error_code)::text as row
					from execution_steps s order by id`,
				)
			).rows.map((row) => row.row);
		const before = await steps();
		expect(before).toHaveLength(6);

		await applyMigrations(database.pool);

		expect(await history(database)).toHaveLength(realCount);
		expect(await exists(database, "public.jobs")).toBe(true);
		expect(await steps()).toEqual(before);
		const indexes = await pool.query<{ name: string }>(
			`select indexname as name from pg_indexes
			where tablename = 'execution_steps' order by indexname`,
		);
		expect(indexes.rows.map((row) => row.name)).toContain(
			"execution_steps_org_execution_node_key",
		);
		expect(indexes.rows.map((row) => row.name)).not.toContain(
			"execution_steps_execution_idx",
		);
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
		expect(await noMigratedTables(database)).toBe(true);
		expect(await lockIsFree(database)).toBe(true);
	});

	// Provas de sanidade de `noMigratedTables`: sem elas, a checagem poderia ficar
	// verde só por estar quebrada (por exemplo, apontando para uma tabela que nunca existe).
	describe("noMigratedTables", () => {
		it("sees organizations in a migrated database", async () => {
			const database = await emptyDatabase("sanity_migrated");
			await applyMigrations(database.pool);

			expect(await exists(database, "public.organizations")).toBe(true);
			expect(await noMigratedTables(database)).toBe(false);
		});

		it("detects the canary created alone", async () => {
			const database = await emptyDatabase("sanity_canary");
			expect(await noMigratedTables(database)).toBe(true);

			await database.pool.query(
				"create table public.database_canary (id uuid primary key)",
			);

			expect(await exists(database, "public.organizations")).toBe(false);
			expect(await noMigratedTables(database)).toBe(false);
		});
	});

	// FLOW-23A-01: as migrations criam tabelas sem schema, e as FKs apontam para `public`.
	// Com o `search_path` padrão (`"$user", public`), um schema com o nome do papel
	// receberia as tabelas e a FK falharia.
	it("creates the tables in public even with a schema named like the role", async () => {
		const database = await emptyDatabase("homonymous_schema");
		const ddl = await database.pool.query<{ ddl: string }>(
			"select format('create schema %I', current_user) as ddl",
		);
		await database.pool.query(ddl.rows[0]?.ddl ?? "");
		// Pré-condição: sem a correção, o schema do papel é o primeiro do caminho.
		const before = await database.pool.query<{ first: string }>(
			"select (current_schemas(false))[1] = current_user as first",
		);
		expect(before.rows).toEqual([{ first: true }]);

		await applyMigrations(database.pool);

		const placed = await database.pool.query<{
			schema: string;
			count: string;
		}>(
			`select table_schema as schema, count(*) as count
			from information_schema.tables
			where table_type = 'BASE TABLE' and table_schema <> 'drizzle'
			and table_schema not in ('pg_catalog', 'information_schema')
			group by table_schema`,
		);
		expect(placed.rows).toEqual([{ schema: "public", count: "7" }]);
	});

	// FLOW-23A-01A: com `public, pg_catalog` no caminho, o `public` vem antes, e uma
	// `public.now()` preexistente sombrearia a nativa nos defaults de `created_at`.
	// Sem o `pg_catalog` na lista, o PostgreSQL o consulta primeiro.
	it("keeps pg_catalog.now() in the created_at defaults when public has its own now()", async () => {
		const database = await emptyDatabase("shadowed_now");
		await database.pool.query(
			`create function public.now() returns timestamptz
			language sql as $$ select '2000-01-01 00:00:00+00'::timestamptz $$`,
		);

		await applyMigrations(database.pool);

		// Funções do `pg_catalog` são objetos fixos: o PostgreSQL não grava dependência
		// sobre elas. Se algum default de `created_at` apontasse para `public.now()`, a
		// dependência apareceria aqui.
		const shadowed = await database.pool.query<{ table: string }>(
			`select c.relname as table
			from pg_depend dep
			join pg_attrdef d on dep.classid = 'pg_attrdef'::regclass and dep.objid = d.oid
			join pg_class c on c.oid = d.adrelid
			join pg_proc p on dep.refclassid = 'pg_proc'::regclass and p.oid = dep.refobjid
			where p.proname = 'now' and p.pronamespace = 'public'::regnamespace
			order by c.relname`,
		);
		expect(shadowed.rows).toEqual([]);

		// E o valor gravado vem do relógio, não da função de 2000.
		const inserted = await database.pool.query<{ year: number }>(
			`insert into organizations (name) values ('Fictitious Organization')
			returning extract(year from created_at)::int as year`,
		);
		expect(inserted.rows[0]?.year).toBeGreaterThanOrEqual(2026);
	});

	it("rejects a database ahead of the journal", async () => {
		const database = await emptyDatabase("ahead");
		await applyMigrations(database.pool, migrationsCopy([newer]));

		await expect(applyMigrations(database.pool)).rejects.toThrow(
			"o journal só",
		);
	});

	// FLOW-14-B05: o Drizzle monta o caminho do SQL com a tag sem conferi-la.
	describe("journal tags", () => {
		const notSimple = "não é um nome simples de arquivo";
		let invalidCases = 0;

		// Troca a tag da última entrada do journal de uma cópia.
		function withTag(tag: unknown): string {
			const folder = migrationsCopy([newer]);
			const journal = readJournal(folder);
			const last = journal.entries.at(-1);
			if (!last) {
				throw new Error("entrada inexistente no journal");
			}
			last.tag = tag as string;
			writeFileSync(
				join(folder, "meta", "_journal.json"),
				JSON.stringify(journal),
			);
			return folder;
		}

		it("does not read a SQL file outside the validated copy", async () => {
			const database = await emptyDatabase("tag_escape");
			// A cópia privada fica em tmpdir(), pasta irmã deste arquivo.
			const name = `flowops-escape-${String(Date.now())}`;
			const outside = join(tmpdir(), `${name}.sql`);
			folders.push(outside);
			writeFileSync(
				outside,
				'CREATE TABLE "t_escaped" ("id" integer);\n',
			);

			await expect(
				applyMigrations(database.pool, withTag(`../${name}`)),
			).rejects.toThrow(notSimple);
			expect(await exists(database, "t_escaped")).toBe(false);
			expect(await exists(database, "drizzle.__drizzle_migrations")).toBe(
				false,
			);
			expect(await lockIsFree(database)).toBe(true);
		});

		it.each([
			["a subfolder", "sub/9002_newer"],
			["a backslash", "sub\\9002_newer"],
			["parent segments", ".."],
			["a name that starts with a dot", ".9002_newer"],
			["a drive letter", "C:9002_newer"],
			["an absolute path", join(tmpdir(), "9002_newer")],
			["a name that is not text", 42],
			["an empty name", ""],
		])("rejects a tag with %s", async (_case, tag) => {
			const database = await emptyDatabase(
				`tag_invalid_${String(++invalidCases)}`,
			);

			await expect(
				applyMigrations(database.pool, withTag(tag)),
			).rejects.toThrow(notSimple);
			expect(await exists(database, "t_9002_newer")).toBe(false);
		});

		it("rejects a tag whose SQL is missing or is not a regular file", async () => {
			const database = await emptyDatabase("tag_not_file");
			const missing = withTag("9003_missing");
			const directory = withTag("9004_directory");
			mkdirSync(join(directory, "9004_directory.sql"));

			for (const folder of [missing, directory]) {
				await expect(
					applyMigrations(database.pool, folder),
				).rejects.toThrow("não é um arquivo comum");
			}
		});

		// FLOW-15A-06: os testes de link usam linkOrSkip (no início do arquivo).
		it("rejects a SQL file that is a link to outside the folder", async (context) => {
			const database = await emptyDatabase("tag_link");
			const outside = join(
				tmpdir(),
				`flowops-link-${String(Date.now())}.sql`,
			);
			folders.push(outside);
			writeFileSync(outside, 'CREATE TABLE "t_linked" ("id" integer);\n');
			const folder = withTag("9006_link");
			linkOrSkip(outside, join(folder, "9006_link.sql"), context.skip);

			// Desde o FLOW-15A-09, o link é recusado antes de ler o journal.
			await expect(
				applyMigrations(database.pool, folder),
			).rejects.toThrow("não pode ser, nem conter, um link simbólico");
			expect(await exists(database, "t_linked")).toBe(false);
		});

		it("rejects a journal that is a link", async (context) => {
			const database = await emptyDatabase("journal_link");
			const folder = migrationsCopy([newer]);
			const real = join(folder, "meta", "_journal.json");
			const moved = join(
				tmpdir(),
				`flowops-journal-${String(Date.now())}.json`,
			);
			folders.push(moved);
			writeFileSync(moved, readFileSync(real));
			rmSync(real);
			linkOrSkip(moved, real, context.skip);

			await expect(
				applyMigrations(database.pool, folder),
			).rejects.toThrow("não pode ser, nem conter, um link simbólico");
		});

		// FLOW-15A-09: só o journal era conferido; com meta/ apontando para fora, o
		// journal de fora passava e o Drizzle o relia depois da validação.
		it("rejects a meta folder that links outside before touching the database", async (context) => {
			const database = await emptyDatabase("meta_link");
			const folder = migrationsCopy([newer]);
			const outside = mkdtempSync(join(tmpdir(), "flowops-meta-"));
			folders.push(outside);
			cpSync(join(folder, "meta"), outside, { recursive: true });
			rmSync(join(folder, "meta"), { recursive: true });
			linkOrSkip(outside, join(folder, "meta"), context.skip, "junction");

			await expect(
				applyMigrations(database.pool, folder),
			).rejects.toThrow("link simbólico");
			expect(await exists(database, "drizzle.__drizzle_migrations")).toBe(
				false,
			);
			expect(await noMigratedTables(database)).toBe(true);
			expect(await lockIsFree(database)).toBe(true);
		});

		it("keeps the tag text out of the message", async () => {
			const database = await emptyDatabase("tag_message");

			const message = await outcomeOf(
				applyMigrations(database.pool, withTag("../fictitious-marker")),
			);

			expect(message).toContain(notSimple);
			expect(message).not.toContain("fictitious-marker");
		});
	});

	it(
		"waits for the migration lock before doing anything",
		lockTest,
		async () => {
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
		},
	);

	it(
		"applies nothing when only a date changes while waiting",
		lockTest,
		async () => {
			const database = await emptyDatabase("date_while_waiting");
			await applyMigrations(database.pool);
			const before = await history(database);
			const folder = migrationsCopy([newer]);
			let outcome: Promise<string> | undefined;

			await holdingAdvisoryLock(
				database,
				MIGRATION_LOCK_KEY,
				async (holder) => {
					outcome = outcomeOf(applyMigrations(database.pool, folder));
					await waitUntilBlocked(holder, "advisory");
					// Com a data mais nova, o migrator sozinho rodaria o SQL de novo.
					shiftDate(folder, realCount - 1, 500);
				},
			);

			expect(await outcome).toContain(
				`a data da migration na posição ${realCount}`,
			);
			expect(await history(database)).toEqual(before);
			expect(await exists(database, "t_9002_newer")).toBe(false);
		},
	);

	it(
		"applies nothing when applied SQL is replaced while waiting",
		lockTest,
		async () => {
			const database = await emptyDatabase("sql_while_waiting");
			await applyMigrations(database.pool);
			const before = await history(database);
			const folder = migrationsCopy([newer]);
			let outcome: Promise<string> | undefined;

			await holdingAdvisoryLock(
				database,
				MIGRATION_LOCK_KEY,
				async (holder) => {
					outcome = outcomeOf(applyMigrations(database.pool, folder));
					await waitUntilBlocked(holder, "advisory");
					writeFileSync(
						join(folder, firstFile),
						'CREATE TABLE "t_swapped" ("id" integer);\n',
					);
				},
			);

			expect(await outcome).toContain("o hash da migration na posição 1");
			expect(await history(database)).toEqual(before);
			expect(await exists(database, "t_swapped")).toBe(false);
			expect(await exists(database, "t_9002_newer")).toBe(false);
			expect(await lockIsFree(database)).toBe(true);
		},
	);

	// Travar a tabela de controle para a execução no meio da validação, depois
	// de a cópia ter sido lida e antes de o Drizzle a ler de novo.
	async function changeAfterValidation(
		database: DatabaseConnection,
		folder: string,
		change: () => void,
	): Promise<string | undefined> {
		let outcome: Promise<string> | undefined;
		await holding(
			database,
			"begin; lock table drizzle.__drizzle_migrations in access exclusive mode",
			"rollback",
			async (holder) => {
				outcome = outcomeOf(applyMigrations(database.pool, folder));
				await waitUntilBlocked(holder, "relation");
				change();
			},
		);
		return outcome;
	}

	it(
		"applies the validated SQL when a file is replaced after validation",
		lockTest,
		async () => {
			const database = await emptyDatabase("sql_after_validation");
			await applyMigrations(database.pool);
			const folder = migrationsCopy([newer]);

			const outcome = await changeAfterValidation(
				database,
				folder,
				() => {
					writeFileSync(
						join(folder, `${newer.tag}.sql`),
						'CREATE TABLE "t_swapped" ("id" integer);\n',
					);
				},
			);

			expect(outcome).toContain(changedDuringRun);
			expect(await exists(database, "t_swapped")).toBe(false);
			expect(await exists(database, "t_9002_newer")).toBe(true);
			expect(await lockIsFree(database)).toBe(true);
		},
	);

	it(
		"records the validated date when the journal changes after validation",
		lockTest,
		async () => {
			const database = await emptyDatabase("date_after_validation");
			await applyMigrations(database.pool);
			const folder = migrationsCopy([newer]);
			const validated = readJournal(folder).entries.at(-1)?.when;

			const outcome = await changeAfterValidation(
				database,
				folder,
				() => {
					shiftDate(folder, realCount, 500);
				},
			);

			expect(outcome).toContain(changedDuringRun);
			expect((await history(database)).at(-1)?.created_at).toBe(
				String(validated),
			);
		},
	);

	// FLOW-15A-12: um link com o mesmo conteúdo escapava da comparação, que lia o
	// destino. Agora o link é uma divergência.
	it(
		"reports a file replaced by a link while the migration runs",
		lockTest,
		async (context) => {
			const database = await emptyDatabase("link_during_apply");
			const folder = migrationsCopy([
				{
					...newer,
					sql: `SELECT pg_advisory_xact_lock(${PAUSE_KEY});
`,
				},
			]);
			let outcome: Promise<string> | undefined;

			await holdingAdvisoryLock(database, PAUSE_KEY, async (holder) => {
				outcome = outcomeOf(applyMigrations(database.pool, folder));
				await waitUntilBlocked(holder, "advisory");
				const file = join(folder, firstFile);
				const twin = join(folder, "twin.txt");
				writeFileSync(twin, readFileSync(file));
				rmSync(file);
				linkOrSkip(twin, file, context.skip);
			});

			expect(await outcome).toContain(changedDuringRun);
		},
	);

	it(
		"reports a file that changes while the migration runs",
		lockTest,
		async () => {
			const database = await emptyDatabase("changed_during_apply");
			// Esta migration espera uma trava do teste, com a cópia já em uso.
			const folder = migrationsCopy([
				{
					...newer,
					sql: `SELECT pg_advisory_xact_lock(${PAUSE_KEY});\n`,
				},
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
		},
	);

	// A migration fictícia adultera o registro anterior, dentro da transação.
	it.each([
		["hash", `SET "hash" = 'tampered'`],
		["date", `SET "created_at" = "created_at" - 1`],
	])(
		"rejects a database record whose %s differs from the validated copy",
		async (column, change) => {
			const database = await emptyDatabase(`record_${column}`);
			await applyMigrations(database.pool);
			const folder = migrationsCopy([
				{
					...newer,
					sql: `UPDATE "drizzle"."__drizzle_migrations" ${change};\n`,
				},
			]);

			await expect(
				applyMigrations(database.pool, folder),
			).rejects.toThrow(recordMismatch);
			expect(await lockIsFree(database)).toBe(true);
		},
	);

	it(
		"removes the private copy after success and failure",
		lockTest,
		async () => {
			const database = await emptyDatabase("private_copy");
			const folder = migrationsCopy([
				{
					...newer,
					sql: `SELECT pg_advisory_xact_lock(${PAUSE_KEY});\n`,
				},
			]);
			const temporary = mkdtempSync(
				join(tmpdir(), "flowops-migrations-"),
			);
			folders.push(temporary);
			// Só este processo passa a criar temporários na pasta vazia do teste.
			for (const name of ["TMPDIR", "TEMP", "TMP"]) {
				vi.stubEnv(name, temporary);
			}
			try {
				let outcome: Promise<string> | undefined;
				await holdingAdvisoryLock(
					database,
					PAUSE_KEY,
					async (holder) => {
						outcome = outcomeOf(
							applyMigrations(database.pool, folder),
						);
						await waitUntilBlocked(holder, "advisory");
						// Controle: durante a execução a cópia existe ali.
						expect(readdirSync(temporary)).toEqual([
							expect.stringMatching(/^flowops-applied-/),
						]);
					},
				);
				expect(await outcome).toBe("applied");
				expect(readdirSync(temporary)).toEqual([]);

				appendFileSync(join(folder, firstFile), "-- edited\n");
				await expect(
					applyMigrations(database.pool, folder),
				).rejects.toThrow("o hash da migration na posição 1");
				expect(readdirSync(temporary)).toEqual([]);
			} finally {
				vi.unstubAllEnvs();
			}
		},
	);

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
