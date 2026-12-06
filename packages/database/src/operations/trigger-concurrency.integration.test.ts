// Prova a trava do disparo com duas conexões (ENG-P15), sem ganchos no código de
// produção, como em concurrency.integration.test.ts. Para parar o disparo depois de
// gravar a execução e as etapas, a conexão do teste segura `jobs` em modo SHARE:
// ela bloqueia o INSERT do job, mas não as leituras nem as travas de linha.
//
// Limpeza: a trava de tabela é devolvida primeiro, num finally, para as operações
// em espera terminarem; só então elas são aguardadas.
import { setTimeout as delay } from "node:timers/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { archiveWorkflow, publishGraph, triggerWorkflow } from "./index.js";
import {
	backendPid,
	createOrganization,
	createWorkflow,
	g1,
	inBackground,
	lockTable,
	readGraph,
	readInput,
	rollbackAndRelease,
	triggerCounts,
	versionsOf,
	waiterOf,
} from "./integration-fixtures.js";

const TEST_TIMEOUT_MS = 30_000;
const WAIT_DEADLINE_MS = 10_000;

async function executionsOf(pool: Pool, workflowId: string) {
	const result = await pool.query<{
		id: string;
		version_id: string;
		steps: number;
		jobs: number;
	}>(
		`select e.id, e.version_id,
			(select count(*) from execution_steps s where s.execution_id = e.id)::int as steps,
			(select count(*) from jobs j where j.execution_id = e.id)::int as jobs
		from executions e where e.workflow_id = $1 order by e.id`,
		[workflowId],
	);
	return result.rows;
}

// Espera até `count` processos estarem bloqueados exatamente por `blocker`, e só
// por ele: `pg_blocking_pids` de cada um é `{blocker}`. Um processo que esperasse
// por outro disparo não contaria, e o prazo venceria.
async function waitersOnlyOf(
	pool: Pool,
	blocker: number,
	count: number,
): Promise<number[]> {
	const deadline = Date.now() + WAIT_DEADLINE_MS;
	for (;;) {
		const result = await pool.query<{ pid: number }>(
			`select pid from pg_stat_activity
			where pid <> pg_backend_pid()
			and pg_blocking_pids(pid) = array[$1]::int[]
			order by pid`,
			[blocker],
		);
		if (result.rows.length > count)
			throw new Error(`more than ${String(count)} backends wait`);
		if (result.rows.length === count) return result.rows.map((r) => r.pid);
		if (Date.now() > deadline)
			throw new Error(`no ${String(count)} backends waited in time`);
		// Intervalo entre consultas, não uma prova: a prova é a consulta acima.
		await delay(10);
	}
}

describe("trigger lock", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		await database?.stop();
	});

	function trigger(organizationId: string, workflowId: string) {
		return inBackground(
			triggerWorkflow(database.db, {
				organizationId,
				workflowId,
				input: readInput("{}"),
				faultInjectionEnabled: false,
			}),
		);
	}

	async function publishedWorkflow(organizationId: string) {
		const workflowId = await createWorkflow(database.pool, organizationId);
		expect(
			await publishGraph(database.db, {
				organizationId,
				workflowId,
				graph: readGraph(g1()),
				faultInjectionEnabled: false,
			}),
		).toMatchObject({ ok: true });
		return workflowId;
	}

	it(
		"(a) archiving locks first: the trigger waits and gets workflow_archived",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await publishedWorkflow(organizationId);
			const before = await triggerCounts(pool);
			const blocker = await lockTable(pool, "workflows");
			let archiving: Promise<unknown> | undefined;
			let triggering: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);

				archiving = inBackground(
					archiveWorkflow(db, { organizationId, workflowId }),
				);
				// O arquivamento travou o workflow (FOR UPDATE) e parou no UPDATE.
				const archiverPid = await waiterOf(pool, blockerPid);
				triggering = trigger(organizationId, workflowId);
				// O FOR SHARE do disparo espera o FOR UPDATE do arquivamento.
				await waiterOf(pool, archiverPid);
				await blocker.query("commit");

				expect(await archiving).toMatchObject({ ok: true });
				expect(await triggering).toEqual({
					ok: false,
					code: "workflow_archived",
				});
				expect(await triggerCounts(pool)).toEqual(before);
			} finally {
				try {
					await rollbackAndRelease(blocker);
				} finally {
					await archiving?.catch(() => undefined);
					await triggering?.catch(() => undefined);
				}
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"(b) the trigger locks first: archiving waits, and the execution exists with its steps and job",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await publishedWorkflow(organizationId);
			const blocker = await lockTable(pool, "jobs");
			let triggering: Promise<unknown> | undefined;
			let archiving: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);

				triggering = trigger(organizationId, workflowId);
				// O disparo travou o workflow, gravou a execução e as etapas e parou no
				// INSERT do job.
				const triggerPid = await waiterOf(pool, blockerPid);
				archiving = inBackground(
					archiveWorkflow(db, { organizationId, workflowId }),
				);
				// O FOR UPDATE do arquivamento espera o FOR SHARE do disparo.
				await waiterOf(pool, triggerPid);
				await blocker.query("commit");

				expect(await triggering).toMatchObject({ ok: true });
				expect(await archiving).toMatchObject({ ok: true });
				const archived = await pool.query<{ archived: boolean }>(
					"select archived_at is not null as archived from workflows where id = $1",
					[workflowId],
				);
				expect(archived.rows[0]?.archived).toBe(true);
				expect(await executionsOf(pool, workflowId)).toEqual([
					expect.objectContaining({ steps: 3, jobs: 1 }),
				]);
			} finally {
				try {
					await rollbackAndRelease(blocker);
				} finally {
					await triggering?.catch(() => undefined);
					await archiving?.catch(() => undefined);
				}
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"(c) the first publication locks first: the trigger waits and runs version 1, written after the wait",
		async () => {
			const { pool, db } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await createWorkflow(pool, organizationId);
			const blocker = await lockTable(pool, "workflow_versions");
			let publishing: Promise<unknown> | undefined;
			let triggering: Promise<unknown> | undefined;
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
				// A publicação travou o workflow e parou no INSERT da versão.
				const publisherPid = await waiterOf(pool, blockerPid);
				triggering = trigger(organizationId, workflowId);
				await waiterOf(pool, publisherPid);

				// Lido só agora, com o disparo já em espera comprovada: a transação dele
				// começou antes. Com now(), a execução e o job teriam esse início.
				const reference = await pool.query<{ at: string }>(
					"select clock_timestamp()::text as at",
				);
				await blocker.query("commit");

				expect(await publishing).toMatchObject({ ok: true, number: 1 });
				const [version] = await versionsOf(pool, workflowId);
				expect(await triggering).toEqual({
					ok: true,
					executionId: expect.any(String) as unknown,
					versionId: version?.id,
				});
				const early = await pool.query<{
					executions: number;
					jobs: number;
				}>(
					`select
						(select count(*) from executions
						where workflow_id = $1 and created_at < $2::timestamptz)::int as executions,
						(select count(*) from jobs j join executions e on e.id = j.execution_id
						where e.workflow_id = $1 and j.run_at < $2::timestamptz)::int as jobs`,
					[workflowId, reference.rows[0]?.at],
				);
				expect(early.rows[0]).toEqual({ executions: 0, jobs: 0 });
				expect(await executionsOf(pool, workflowId)).toEqual([
					expect.objectContaining({
						version_id: version?.id,
						steps: 3,
						jobs: 1,
					}),
				]);
			} finally {
				try {
					await rollbackAndRelease(blocker);
				} finally {
					await publishing?.catch(() => undefined);
					await triggering?.catch(() => undefined);
				}
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"two triggers of the same workflow wait together, blocked only by the test connection",
		async () => {
			const { pool } = database;
			const organizationId = await createOrganization(pool);
			const workflowId = await publishedWorkflow(organizationId);
			const blocker = await lockTable(pool, "jobs");
			let first: Promise<unknown> | undefined;
			let second: Promise<unknown> | undefined;
			try {
				const blockerPid = await backendPid(blocker);

				first = trigger(organizationId, workflowId);
				await waitersOnlyOf(pool, blockerPid, 1);
				// Com FOR UPDATE, o segundo esperaria o primeiro, e não a conexão do teste.
				second = trigger(organizationId, workflowId);
				await waitersOnlyOf(pool, blockerPid, 2);
				await blocker.query("commit");

				expect(await Promise.all([first, second])).toEqual([
					expect.objectContaining({ ok: true }),
					expect.objectContaining({ ok: true }),
				]);
				expect(await executionsOf(pool, workflowId)).toEqual([
					expect.objectContaining({ steps: 3, jobs: 1 }),
					expect.objectContaining({ steps: 3, jobs: 1 }),
				]);
			} finally {
				try {
					await rollbackAndRelease(blocker);
				} finally {
					await first?.catch(() => undefined);
					await second?.catch(() => undefined);
				}
			}
		},
		TEST_TIMEOUT_MS,
	);
});
