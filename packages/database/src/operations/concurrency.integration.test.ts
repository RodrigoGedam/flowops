// Prova a trava do workflow com duas conexões (ENG-P15 e P21), sem ganchos no código
// de produção. Para parar uma operação depois que ela travou o workflow, uma conexão
// do teste segura uma trava de tabela em modo SHARE: ela bloqueia INSERT e UPDATE,
// mas não SELECT nem SELECT ... FOR UPDATE. Antes de soltar qualquer trava, o teste
// prova com pg_blocking_pids quem espera por quem.
import { setTimeout as delay } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseConnection } from "../client.js";
import { applyMigrations } from "../migrate.js";
import { closeWithin } from "../testing/close-within.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import {
	archiveWorkflow,
	publishDraft,
	publishGraph,
	type Database,
} from "./index.js";
import {
	createOrganization,
	createWorkflow,
	g1,
	readGraph,
	versionsOf,
} from "./integration-fixtures.js";

// Prazo máximo para uma espera aparecer. A consulta se repete até lá; passou o prazo,
// o teste reprova.
const WAIT_DEADLINE_MS = 10_000;
const TEST_TIMEOUT_MS = 30_000;

async function backendPid(client: PoolClient): Promise<number> {
	const result = await client.query<{ pid: number }>(
		"select pg_backend_pid() as pid",
	);
	const pid = result.rows[0]?.pid;
	if (pid === undefined) throw new Error("no backend pid");
	return pid;
}

// Devolve o processo que espera por `blocker`. Exige exatamente um: a espera de
// cada cenário é conhecida, e uma segunda indicaria um teste mal montado.
async function waiterOf(pool: Pool, blocker: number): Promise<number> {
	const deadline = Date.now() + WAIT_DEADLINE_MS;
	for (;;) {
		const result = await pool.query<{ pid: number }>(
			`select pid from pg_stat_activity
			where pid <> pg_backend_pid() and $1 = any(pg_blocking_pids(pid))`,
			[blocker],
		);
		if (result.rows.length > 1)
			throw new Error(`more than one backend waits on ${blocker}`);
		const pid = result.rows[0]?.pid;
		if (pid !== undefined) return pid;
		if (Date.now() > deadline)
			throw new Error(`no backend waited on ${blocker} in time`);
		// Intervalo entre consultas, não uma prova: a prova é a consulta acima.
		await delay(10);
	}
}

// Uma operação em segundo plano. A rejeição fica marcada como tratada para não
// derrubar o processo se o teste falhar antes de esperar por ela.
function inBackground<T>(promise: Promise<T>): Promise<T> {
	promise.catch(() => undefined);
	return promise;
}

// Solta a trava e devolve a conexão, sem esconder a falha do teste.
async function release(client: PoolClient): Promise<void> {
	try {
		await client.query("rollback");
	} finally {
		client.release();
	}
}

// Fixture do salvamento do rascunho (ENG-P19 e P21): trava e grava na mesma
// transação. O salvamento real é da 3.6b.
async function lockForSave(
	client: PoolClient,
	organizationId: string,
	workflowId: string,
): Promise<void> {
	await client.query("begin");
	await client.query(
		"select id from workflows where id = $1 and organization_id = $2 for update",
		[workflowId, organizationId],
	);
}

async function writeDraft(
	client: PoolClient,
	organizationId: string,
	workflowId: string,
	text: string,
): Promise<void> {
	await client.query(
		`update workflows set draft_graph = $3, updated_at = clock_timestamp()
		where id = $1 and organization_id = $2`,
		[workflowId, organizationId, text],
	);
}

async function draftOf(pool: Pool, workflowId: string): Promise<string> {
	const result = await pool.query<{ draft_graph: string }>(
		"select draft_graph from workflows where id = $1",
		[workflowId],
	);
	return result.rows[0]?.draft_graph ?? "(missing)";
}

async function lockTable(pool: Pool, table: string): Promise<PoolClient> {
	const client = await pool.connect();
	try {
		await client.query("begin");
		await client.query(`lock table ${table} in share mode`);
	} catch (error) {
		await release(client);
		throw error;
	}
	return client;
}

function thresholdOf(graph: unknown): unknown {
	const nodes = (graph as { nodes: { config: { value?: unknown } }[] }).nodes;
	return nodes[1]?.config.value;
}

// ENG-P21 (a): o salvamento de B trava primeiro; a publicação espera e publica B.
async function saveLocksFirst(db: Database, pool: Pool): Promise<void> {
	const organizationId = await createOrganization(pool);
	const workflowId = await createWorkflow(pool, organizationId, g1("50000"));
	const saver = await pool.connect();
	let publishing: Promise<unknown> | undefined;
	try {
		const saverPid = await backendPid(saver);
		await lockForSave(saver, organizationId, workflowId);
		await writeDraft(saver, organizationId, workflowId, g1("90000"));

		publishing = inBackground(
			publishDraft(db, {
				organizationId,
				workflowId,
				faultInjectionEnabled: false,
			}),
		);
		await waiterOf(pool, saverPid);
		await saver.query("commit");

		expect(await publishing).toMatchObject({ ok: true, number: 1 });
		const [version] = await versionsOf(pool, workflowId);
		expect(thresholdOf(version?.graph)).toBe(90000);
	} finally {
		await release(saver);
		await publishing?.catch(() => undefined);
	}
}

describe("workflow lock", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		await database?.stop();
	});

	it(
		"the draft save locks first: the publication waits and publishes B",
		() => saveLocksFirst(database.db, database.pool),
		TEST_TIMEOUT_MS,
	);

	it(
		"the publication of A locks first: the save of B waits, the version is A and the draft becomes B",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await createWorkflow(
				pool,
				organizationId,
				g1("50000"),
			);
			const blocker = await lockTable(pool, "workflow_versions");
			const saver = await pool.connect();
			let publishing: Promise<unknown> | undefined;
			let saving: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);
				const saverPid = await backendPid(saver);

				publishing = inBackground(
					publishDraft(db, {
						organizationId,
						workflowId,
						faultInjectionEnabled: false,
					}),
				);
				// A publicação travou o workflow, leu A e parou no INSERT da versão.
				const publisherPid = await waiterOf(pool, blockerPid);

				saving = inBackground(
					(async () => {
						await lockForSave(saver, organizationId, workflowId);
						await writeDraft(
							saver,
							organizationId,
							workflowId,
							g1("90000"),
						);
						await saver.query("commit");
					})(),
				);
				expect(await waiterOf(pool, publisherPid)).toBe(saverPid);
				await blocker.query("commit");

				expect(await publishing).toMatchObject({ ok: true, number: 1 });
				await saving;
				const [version] = await versionsOf(pool, workflowId);
				expect(thresholdOf(version?.graph)).toBe(50000);
				expect(await draftOf(pool, workflowId)).toBe(g1("90000"));
			} finally {
				await release(blocker);
				await publishing?.catch(() => undefined);
				await saving?.catch(() => undefined);
				await release(saver);
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"two publications of the same workflow give versions 1 and 2, written after the wait",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await createWorkflow(pool, organizationId);
			const publish = () =>
				inBackground(
					publishGraph(db, {
						organizationId,
						workflowId,
						graph: readGraph(g1()),
						faultInjectionEnabled: false,
					}),
				);
			const blocker = await lockTable(pool, "workflow_versions");
			let first: Promise<unknown> | undefined;
			let second: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);

				first = publish();
				const firstPid = await waiterOf(pool, blockerPid);
				second = publish();
				await waiterOf(pool, firstPid);

				// Lido só agora: as duas transações já começaram e estão em espera
				// comprovada. Com now(), as duas versões teriam o início da própria
				// transação, anterior a esta referência.
				const reference = await pool.query<{ at: string }>(
					"select clock_timestamp()::text as at",
				);
				await blocker.query("commit");

				const results = await Promise.all([first, second]);
				expect(results).toEqual([
					expect.objectContaining({ ok: true, number: 1 }),
					expect.objectContaining({ ok: true, number: 2 }),
				]);
				const early = await pool.query<{
					early: number;
					total: number;
				}>(
					`select count(*) filter (where created_at < $2::timestamptz)::int as early,
						count(*)::int as total
					from workflow_versions where workflow_id = $1`,
					[workflowId, reference.rows[0]?.at],
				);
				expect(early.rows[0]).toEqual({ early: 0, total: 2 });
			} finally {
				await release(blocker);
				await first?.catch(() => undefined);
				await second?.catch(() => undefined);
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"archiving locks first: the publication waits and gets workflow_archived",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await createWorkflow(pool, organizationId);
			const blocker = await lockTable(pool, "workflows");
			let archiving: Promise<unknown> | undefined;
			let publishing: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);

				archiving = inBackground(
					archiveWorkflow(db, { organizationId, workflowId }),
				);
				// O arquivamento travou o workflow e parou no UPDATE.
				const archiverPid = await waiterOf(pool, blockerPid);
				publishing = inBackground(
					publishGraph(db, {
						organizationId,
						workflowId,
						graph: readGraph(g1()),
						faultInjectionEnabled: false,
					}),
				);
				await waiterOf(pool, archiverPid);
				await blocker.query("commit");

				expect(await archiving).toMatchObject({ ok: true });
				expect(await publishing).toEqual({
					ok: false,
					code: "workflow_archived",
				});
				expect(await versionsOf(pool, workflowId)).toEqual([]);
			} finally {
				await release(blocker);
				await archiving?.catch(() => undefined);
				await publishing?.catch(() => undefined);
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"the publication locks first: archiving waits, the version exists and the workflow is archived",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await createWorkflow(pool, organizationId);
			const blocker = await lockTable(pool, "workflow_versions");
			let publishing: Promise<unknown> | undefined;
			let archiving: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);

				publishing = inBackground(
					publishGraph(db, {
						organizationId,
						workflowId,
						graph: readGraph(g1()),
						faultInjectionEnabled: false,
					}),
				);
				const publisherPid = await waiterOf(pool, blockerPid);
				archiving = inBackground(
					archiveWorkflow(db, { organizationId, workflowId }),
				);
				await waiterOf(pool, publisherPid);
				await blocker.query("commit");

				expect(await publishing).toMatchObject({ ok: true, number: 1 });
				expect(await archiving).toMatchObject({ ok: true });
				expect(await versionsOf(pool, workflowId)).toHaveLength(1);
				const row = await pool.query<{ archived: boolean }>(
					"select archived_at is not null as archived from workflows where id = $1",
					[workflowId],
				);
				expect(row.rows[0]?.archived).toBe(true);
			} finally {
				await release(blocker);
				await publishing?.catch(() => undefined);
				await archiving?.catch(() => undefined);
			}
		},
		TEST_TIMEOUT_MS,
	);

	// Um banco próprio, com outro nível padrão de isolamento. As operações abrem a
	// transação com READ COMMITTED explícito; sem isso, a publicação que esperou a
	// trava recusaria a linha alterada (40001) ou leria o rascunho antigo.
	describe("with default_transaction_isolation = repeatable read", () => {
		let repeatable: DatabaseConnection | undefined;

		beforeAll(async () => {
			await database.pool.query(
				"create database flowops_repeatable_read",
			);
			// Aplicado antes de abrir as conexões do teste: vale para toda conexão nova.
			await database.pool.query(
				"alter database flowops_repeatable_read set default_transaction_isolation = 'repeatable read'",
			);
			const url = new URL(database.connectionString);
			url.pathname = "/flowops_repeatable_read";
			repeatable = createDatabase(url.toString());
			await applyMigrations(repeatable.pool);
		});

		afterAll(async () => {
			if (repeatable) await closeWithin(repeatable.close);
		});

		it(
			"the draft save locks first: the publication still waits and publishes B",
			async () => {
				if (!repeatable) throw new Error("database not ready");
				const shown = await repeatable.pool.query<{
					default_transaction_isolation: string;
				}>("show default_transaction_isolation");
				expect(shown.rows[0]?.default_transaction_isolation).toBe(
					"repeatable read",
				);

				await saveLocksFirst(repeatable.db, repeatable.pool);
			},
			TEST_TIMEOUT_MS,
		);
	});
});
