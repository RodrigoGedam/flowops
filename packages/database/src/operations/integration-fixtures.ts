// Dados fictícios e consultas de apoio dos testes de integração das operações. Os
// testes gravam por SQL direto, para não depender das operações que provam.
import {
	readJson,
	type JsonNode,
	type JsonReadResult,
} from "@flowops/workflow-engine";
import { setTimeout as delay } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import { CAPTURE_QUERY } from "../queue/capture-query.js";
import type { Lease } from "../queue/results.js";
import { publishGraph } from "./publish.js";
import { triggerWorkflow } from "./trigger.js";
import { GRAPH_MAX_DEPTH, type Database } from "./workflow-lock.js";

// G1 da especificação (engine.md, seção 1), com o limiar da condição como texto: o
// token vai como foi escrito, e `extraValue` acrescenta um campo literal à
// transformação.
export function g1(threshold = "50000", extraValue?: string): string {
	const extra =
		extraValue === undefined ? "" : `, "k": { "value": ${extraValue} }`;
	return `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "is_priority", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": ${threshold} } },
		{ "id": "set_priority", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" }, "priority": { "value": "high" }${extra} } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "is_priority" },
		{ "id": "e2", "source": "is_priority", "target": "set_priority", "sourceOutput": "true" }
	]
}`;
}

// G2 da especificação: falha controlada com n = 2.
export const G2 = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "flaky", "type": "fault_injection", "config": { "fail_first_n_attempts": 2 } },
		{ "id": "after", "type": "transform", "config": { "mapping": { "status": { "value": "ok" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "flaky" },
		{ "id": "e2", "source": "flaky", "target": "after" }
	]
}`;

// G3 da especificação: dois ramos, `any` e referência a etapa anterior.
export const G3 = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "any": [
			{ "path": "order.total_cents", "operator": ">", "value": 50000 },
			{ "path": "customer.tags", "operator": "contains", "value": "vip" }
		] } },
		{ "id": "high", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" } } } },
		{ "id": "normal", "type": "transform", "config": { "mapping": { "priority": { "value": "normal" } } } },
		{ "id": "summary", "type": "transform", "config": { "mapping": { "ref": { "path": "$steps.high.orderId" }, "matched": { "path": "$steps.c.result" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "high", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "normal", "sourceOutput": "false" },
		{ "id": "e4", "source": "high", "target": "summary" }
	]
}`;

// Exemplo da ENG-V24: ciclo entre `a` e `b`.
export const CYCLE = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "a", "target": "b" }, { "id": "e2", "source": "b", "target": "a" }]
}`;

export function readGraphText(text: string): JsonReadResult {
	return readJson(text, { mode: "document", maxDepth: GRAPH_MAX_DEPTH });
}

// O papel de quem chama o triggerWorkflow: ler o input antes, com o limite de 32
// níveis (ENG-P14).
export function readInput(text: string): JsonNode {
	const result = readJson(text, { mode: "document", maxDepth: 32 });
	if (!result.ok) throw new Error("fixture input is unreadable");
	return result.node;
}

// O papel de quem chama o publishGraph: ler o texto antes, com o limite de 38.
export function readGraph(text: string): JsonNode {
	const result = readGraphText(text);
	if (!result.ok) throw new Error("fixture graph is unreadable");
	return result.node;
}

async function insertReturningId(
	pool: Pool,
	query: string,
	params: unknown[],
): Promise<string> {
	const result = await pool.query<{ id: string }>(query, params);
	const id = result.rows[0]?.id;
	if (id === undefined) throw new Error("insert returned no id");
	return id;
}

export function createOrganization(pool: Pool): Promise<string> {
	return insertReturningId(
		pool,
		"insert into organizations (name) values ('Fictitious Org') returning id",
		[],
	);
}

export function createWorkflow(
	pool: Pool,
	organizationId: string,
	draftGraph: string = g1(),
): Promise<string> {
	return insertReturningId(
		pool,
		`insert into workflows (organization_id, name, draft_graph, draft_layout)
		values ($1, 'Fictitious workflow', $2, '{}') returning id`,
		[organizationId, draftGraph],
	);
}

export type VersionRow = {
	id: string;
	organization_id: string;
	number: number;
	graph: unknown;
};

export async function versionsOf(
	pool: Pool,
	workflowId: string,
): Promise<VersionRow[]> {
	const result = await pool.query<VersionRow>(
		`select id, organization_id, number, graph from workflow_versions
		where workflow_id = $1 order by number`,
		[workflowId],
	);
	return result.rows;
}

// A linha do workflow como texto, com os instantes em microssegundos: compara o
// estado antes e depois de uma operação sem perder precisão.
export async function workflowSnapshot(
	pool: Pool,
	workflowId: string,
): Promise<string> {
	const result = await pool.query<{ row: string }>(
		"select row(w.*)::text as row from workflows w where id = $1",
		[workflowId],
	);
	return result.rows[0]?.row ?? "(missing)";
}

// Total de linhas das tabelas que o disparo grava, em todo o banco: uma recusa não
// muda nenhum deles.
export async function triggerCounts(
	pool: Pool,
): Promise<{ executions: number; steps: number; jobs: number }> {
	const result = await pool.query<{
		executions: number;
		steps: number;
		jobs: number;
	}>(
		`select (select count(*) from executions)::int as executions,
			(select count(*) from execution_steps)::int as steps,
			(select count(*) from jobs)::int as jobs`,
	);
	const row = result.rows[0];
	if (!row) throw new Error("no counts");
	return row;
}

export async function totalVersions(pool: Pool): Promise<number> {
	const result = await pool.query<{ total: number }>(
		"select count(*)::int as total from workflow_versions",
	);
	return result.rows[0]?.total ?? -1;
}

// Espera comprovada
// -----------------
// Para parar uma operação depois que ela travou o workflow, uma conexão do teste
// segura uma trava de tabela em modo SHARE: ela bloqueia INSERT e UPDATE, mas não
// SELECT nem SELECT ... FOR UPDATE. Antes de soltar qualquer trava, o teste prova
// com pg_blocking_pids quem espera por quem.

// Prazo máximo para uma espera aparecer. A consulta se repete até lá; passou o
// prazo, o teste reprova.
const WAIT_DEADLINE_MS = 10_000;

export async function backendPid(client: PoolClient): Promise<number> {
	const result = await client.query<{ pid: number }>(
		"select pg_backend_pid() as pid",
	);
	const pid = result.rows[0]?.pid;
	if (pid === undefined) throw new Error("no backend pid");
	return pid;
}

// Devolve o processo que espera por `blocker`. Exige exatamente um: a espera de
// cada cenário é conhecida, e uma segunda indicaria um teste mal montado.
export async function waiterOf(pool: Pool, blocker: number): Promise<number> {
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
export function inBackground<T>(promise: Promise<T>): Promise<T> {
	promise.catch(() => undefined);
	return promise;
}

// Desfaz a transação aberta (soltando as travas) e devolve a conexão. Se o ROLLBACK
// falhar, a conexão é descartada, para não voltar ao pool no meio de uma transação,
// e a falha chega ao teste.
export async function rollbackAndRelease(client: PoolClient): Promise<void> {
	let failed = false;
	try {
		await client.query("rollback");
	} catch (error) {
		failed = true;
		throw error;
	} finally {
		client.release(failed);
	}
}

// Abre uma transação que segura `table` em modo SHARE.
export async function lockTable(
	pool: Pool,
	table:
		| "workflows"
		| "workflow_versions"
		| "jobs"
		| "step_attempts"
		| "executions",
): Promise<PoolClient> {
	const client = await pool.connect();
	try {
		await client.query("begin");
		await client.query(`lock table ${table} in share mode`);
	} catch (error) {
		await rollbackAndRelease(client);
		throw error;
	}
	return client;
}

// Fila (2.4b)
// -----------
// Apoio dos testes da captura, do lease e da falha terminal.

export type TriggeredExecution = {
	organizationId: string;
	workflowId: string;
	executionId: string;
	// O job do gatilho, o único que o disparo cria.
	jobId: string;
};

// Publica `graphText` num workflow novo de uma organização nova e o dispara. O disparo
// e a publicação não são o que estes testes provam; aqui só montam o ponto de partida
// real: execução e etapas `queued` e o job do gatilho.
export async function triggeredExecution(
	db: Database,
	pool: Pool,
	graphText: string = g1(),
	organizationId?: string,
): Promise<TriggeredExecution> {
	const organization = organizationId ?? (await createOrganization(pool));
	const workflowId = await createWorkflow(pool, organization, graphText);
	const published = await publishGraph(db, {
		organizationId: organization,
		workflowId,
		graph: readGraph(graphText),
		faultInjectionEnabled: true,
	});
	if (!published.ok) throw new Error("fixture graph was not published");
	return triggerAgain(db, pool, organization, workflowId);
}

// Outra execução do mesmo workflow, já publicado.
export async function triggerAgain(
	db: Database,
	pool: Pool,
	organizationId: string,
	workflowId: string,
): Promise<TriggeredExecution> {
	const triggered = await triggerWorkflow(db, {
		organizationId,
		workflowId,
		input: readInput("{}"),
		faultInjectionEnabled: true,
	});
	if (!triggered.ok) throw new Error("fixture execution was not triggered");
	const job = await pool.query<{ id: string }>(
		"select id from jobs where execution_id = $1",
		[triggered.executionId],
	);
	const jobId = job.rows[0]?.id;
	if (jobId === undefined) throw new Error("fixture job is missing");
	return {
		organizationId,
		workflowId,
		executionId: triggered.executionId,
		jobId,
	};
}

// Faz por SQL o que a captura faz (ENG-J04 e J13), sem passar pelo captureJob: os
// testes do lease e da falha terminal não dependem da operação de captura. Se o job
// estava `running`, a tentativa atual vira `abandoned`.
export async function leaseBySql(pool: Pool, jobId: string): Promise<Lease> {
	const client = await pool.connect();
	let discard = false;
	try {
		await client.query("begin");
		const job = await client.query<{
			organization_id: string;
			execution_id: string;
			node_id: string;
			status: string;
			attempt_count: number;
			step_id: string;
		}>(
			`select j.organization_id, j.execution_id, j.node_id, j.status, j.attempt_count,
				s.id as step_id
			from jobs j
			join execution_steps s on s.organization_id = j.organization_id
				and s.execution_id = j.execution_id and s.node_id = j.node_id
			where j.id = $1
			for update of j`,
			[jobId],
		);
		const row = job.rows[0];
		if (!row) throw new Error("fixture job is missing");
		if (row.status === "running")
			await client.query(
				`update step_attempts
				set status = 'abandoned', error_code = 'lease_expired', finished_at = clock_timestamp()
				where step_id = $1 and number = $2 and status = 'running'`,
				[row.step_id, row.attempt_count],
			);
		const leased = await client.query<{
			lease_token: string;
			attempt_count: number;
		}>(
			`update jobs
			set status = 'running', lease_token = gen_random_uuid(),
				locked_until = clock_timestamp() + interval '30 seconds',
				attempt_count = attempt_count + 1
			where id = $1
			returning lease_token, attempt_count`,
			[jobId],
		);
		const lease = leased.rows[0];
		if (!lease) throw new Error("fixture lease is missing");
		await client.query(
			`insert into step_attempts (organization_id, step_id, number, status, started_at)
			values ($1, $2, $3, 'running', clock_timestamp())`,
			[row.organization_id, row.step_id, lease.attempt_count],
		);
		await client.query(
			"update execution_steps set status = 'running' where id = $1",
			[row.step_id],
		);
		await client.query(
			"update executions set status = 'running' where id = $1 and status = 'queued'",
			[row.execution_id],
		);
		await client.query("commit");
		return { jobId, leaseToken: lease.lease_token };
	} catch (error) {
		// A exceção original é a que sobe. Se o ROLLBACK também falhar, a conexão é
		// descartada, para não voltar ao pool no meio de uma transação.
		await client.query("rollback").catch(() => {
			discard = true;
		});
		throw error;
	} finally {
		client.release(discard);
	}
}

// Vence o lease sem esperar 30 s: o prazo passa a 1 s atrás do relógio do banco.
export async function expireLease(pool: Pool, jobId: string): Promise<void> {
	const result = await pool.query(
		`update jobs set locked_until = clock_timestamp() - interval '1 second'
		where id = $1 and status = 'running'`,
		[jobId],
	);
	if (result.rowCount !== 1) throw new Error("fixture lease did not expire");
}

// Vence o `run_at` de um job `queued` sem esperar a retentativa (2.5b): ele passa a 1 s
// atrás do relógio do banco.
export async function makeDue(pool: Pool, jobId: string): Promise<void> {
	const result = await pool.query(
		`update jobs set run_at = clock_timestamp() - interval '1 second'
		where id = $1 and status = 'queued'`,
		[jobId],
	);
	if (result.rowCount !== 1)
		throw new Error("fixture job did not become due");
}

// Leva o `run_at` de um job `queued` para 1 hora à frente do relógio do banco. Prova
// que a captura recusa um job ainda não vencido sem depender da velocidade da
// máquina: uma espera curta, como os 2 s da primeira retentativa, pode vencer antes
// da captura do teste (FLOW-25B-01).
export async function postpone(pool: Pool, jobId: string): Promise<void> {
	const result = await pool.query(
		`update jobs set run_at = clock_timestamp() + interval '1 hour'
		where id = $1 and status = 'queued'`,
		[jobId],
	);
	if (result.rowCount !== 1) throw new Error("fixture job was not postponed");
}

// Token de teste fixo, com letras de a a f em todos os grupos: a versão em maiúsculas
// é sempre diferente dele. Um token sorteado pode, por acaso, não ter letras, e então
// `toUpperCase()` não mudaria nada (FLOW-25B-04).
export const LETTERS_TOKEN = "abcdef12-abcd-4ef0-abcd-ef0123abcdef";

// Grava `token` como o lease do job `running`, sem mexer no prazo.
export async function setLeaseToken(
	pool: Pool,
	jobId: string,
	token: string,
): Promise<void> {
	const result = await pool.query(
		"update jobs set lease_token = $2 where id = $1 and status = 'running'",
		[jobId, token],
	);
	if (result.rowCount !== 1) throw new Error("fixture token was not set");
}

// Estado da fila de uma execução como texto, com os instantes em microssegundos: a
// execução, as etapas, os jobs e as tentativas, em ordem estável. Compara o banco
// antes e depois de uma operação que não deveria gravar nada.
export async function queueSnapshot(
	pool: Pool,
	executionId: string,
): Promise<string[]> {
	const result = await pool.query<{ line: string }>(
		`select line from (
			select 0 as kind, '' as node_id, 0 as number, row(e.*)::text as line
			from executions e where e.id = $1
			union all
			select 1, s.node_id, 0, row(s.*)::text
			from execution_steps s where s.execution_id = $1
			union all
			select 2, j.node_id, 0, row(j.*)::text
			from jobs j where j.execution_id = $1
			union all
			select 3, s.node_id, a.number, row(a.*)::text
			from step_attempts a join execution_steps s on s.id = a.step_id
			where s.execution_id = $1
		) snapshot order by kind, node_id, number`,
		[executionId],
	);
	return result.rows.map((row) => row.line);
}

// IDs que a consulta da captura devolveria agora, numa transação desfeita em seguida:
// mostra se um job é capturável sem capturá-lo.
export async function capturableNow(pool: Pool): Promise<string[]> {
	const client = await pool.connect();
	try {
		await client.query("begin");
		const result = await client.query<{ id: string }>(CAPTURE_QUERY);
		return result.rows.map((row) => row.id);
	} finally {
		await rollbackAndRelease(client);
	}
}

// Abre uma transação que trava a linha do job, sem alterá-la.
export async function lockJobRow(
	pool: Pool,
	jobId: string,
): Promise<PoolClient> {
	const client = await pool.connect();
	try {
		await client.query("begin");
		const locked = await client.query(
			"select id from jobs where id = $1 for update",
			[jobId],
		);
		if (locked.rowCount !== 1) throw new Error("fixture job is missing");
	} catch (error) {
		await rollbackAndRelease(client);
		throw error;
	}
	return client;
}

// Prazo para uma operação que não deveria esperar trava nenhuma. Se uma regressão a
// fizer esperar, o teste reprova no prazo, em vez de ficar parado.
export async function withinDeadline<T>(
	promise: Promise<T>,
	ms: number,
	what: string,
): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const deadline = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			reject(new Error(`${what} did not finish within ${String(ms)} ms`));
		}, ms);
	});
	try {
		return await Promise.race([inBackground(promise), deadline]);
	} finally {
		clearTimeout(timer);
	}
}

// Espera o relógio do banco passar do `locked_until` do job. A consulta não trava a
// linha, então funciona com ela travada por outra transação.
export async function untilLeaseExpires(
	pool: Pool,
	jobId: string,
): Promise<void> {
	const deadline = Date.now() + WAIT_DEADLINE_MS;
	for (;;) {
		const result = await pool.query<{ expired: boolean }>(
			"select locked_until <= clock_timestamp() as expired from jobs where id = $1",
			[jobId],
		);
		if (result.rows[0]?.expired === true) return;
		if (Date.now() > deadline)
			throw new Error("the lease did not expire in time");
		// Intervalo entre consultas, não uma prova: a prova é a consulta acima.
		await delay(50);
	}
}

// Leva a execução por SQL ao ponto em que o job de `nodeId` espera na fila: o job
// ativo vira `succeeded`, as etapas de `succeeded` recebem a saída, as de `skipped`
// recebem o motivo, a execução fica `running` e o job de `nodeId` entra `queued`, com
// `run_at` vencido. Devolve o ID do job novo.
export async function advanceExecution(
	pool: Pool,
	executionId: string,
	nodeId: string,
	done: {
		succeeded: { nodeId: string; output: string }[];
		skipped?: { nodeId: string; reason: string }[];
	},
): Promise<string> {
	const client = await pool.connect();
	let discard = false;
	try {
		await client.query("begin");
		await client.query(
			`update jobs set status = 'succeeded', lease_token = null, locked_until = null
			where execution_id = $1 and status in ('queued', 'running')`,
			[executionId],
		);
		for (const step of done.succeeded)
			await client.query(
				`update execution_steps set status = 'succeeded', output = $3::jsonb
				where execution_id = $1 and node_id = $2`,
				[executionId, step.nodeId, step.output],
			);
		for (const step of done.skipped ?? [])
			await client.query(
				`update execution_steps set status = 'skipped', skip_reason = $3
				where execution_id = $1 and node_id = $2`,
				[executionId, step.nodeId, step.reason],
			);
		await client.query(
			"update executions set status = 'running' where id = $1",
			[executionId],
		);
		const job = await client.query<{ id: string }>(
			`insert into jobs (organization_id, execution_id, node_id, status, run_at)
			select organization_id, id, $2, 'queued', clock_timestamp()
			from executions where id = $1
			returning id`,
			[executionId, nodeId],
		);
		await client.query("commit");
		const jobId = job.rows[0]?.id;
		if (jobId === undefined) throw new Error("fixture job is missing");
		return jobId;
	} catch (error) {
		// A exceção original é a que sobe. Se o ROLLBACK também falhar, a conexão é
		// descartada, para não voltar ao pool no meio de uma transação.
		await client.query("rollback").catch(() => {
			discard = true;
		});
		throw error;
	} finally {
		client.release(discard);
	}
}

export type StepRow = {
	node_id: string;
	status: string;
	skip_reason: string | null;
	error_code: string | null;
};

export async function stepsOf(
	pool: Pool,
	executionId: string,
): Promise<StepRow[]> {
	const result = await pool.query<StepRow>(
		`select node_id, status, skip_reason, error_code from execution_steps
		where execution_id = $1 order by node_id`,
		[executionId],
	);
	return result.rows;
}

export type StepErrorRow = {
	node_id: string;
	error_code: string | null;
	error_field: string | null;
	error_path: string | null;
};

// Código, campo e caminho do erro de cada etapa (2.5b). Fica fora do `stepsOf` para
// não mudar a forma que os testes anteriores comparam.
export async function stepErrorsOf(
	pool: Pool,
	executionId: string,
): Promise<StepErrorRow[]> {
	const result = await pool.query<StepErrorRow>(
		`select node_id, error_code, error_field, error_path from execution_steps
		where execution_id = $1 order by node_id`,
		[executionId],
	);
	return result.rows;
}

export type AttemptRow = {
	node_id: string;
	number: number;
	status: string;
	error_code: string | null;
	started_at: string;
	finished_at: string | null;
};

// Instantes como texto, em microssegundos, para comparar igualdade exata.
export async function attemptsOf(
	pool: Pool,
	executionId: string,
): Promise<AttemptRow[]> {
	const result = await pool.query<AttemptRow>(
		`select s.node_id, a.number, a.status, a.error_code,
			a.started_at::text, a.finished_at::text
		from step_attempts a join execution_steps s on s.id = a.step_id
		where s.execution_id = $1 order by s.node_id, a.number`,
		[executionId],
	);
	return result.rows;
}

export type JobRow = {
	id: string;
	node_id: string;
	status: string;
	attempt_count: number;
	lease_token: string | null;
	locked_until: string | null;
	run_at: string;
};

export async function jobsOf(
	pool: Pool,
	executionId: string,
): Promise<JobRow[]> {
	const result = await pool.query<JobRow>(
		`select id, node_id, status, attempt_count, lease_token,
			locked_until::text, run_at::text
		from jobs where execution_id = $1 order by node_id`,
		[executionId],
	);
	return result.rows;
}

export async function executionStateOf(
	pool: Pool,
	executionId: string,
): Promise<{ status: string; finished_at: string | null }> {
	const result = await pool.query<{
		status: string;
		finished_at: string | null;
	}>("select status, finished_at::text from executions where id = $1", [
		executionId,
	]);
	const row = result.rows[0];
	if (!row) throw new Error("execution is missing");
	return row;
}

// ENG-S15 depois de uma falha terminal: nenhuma etapa nem job não terminal.
export async function activeRowsOf(
	pool: Pool,
	executionId: string,
): Promise<{ steps: number; jobs: number }> {
	const result = await pool.query<{ steps: number; jobs: number }>(
		`select
			(select count(*) from execution_steps
			where execution_id = $1 and status in ('queued', 'running'))::int as steps,
			(select count(*) from jobs
			where execution_id = $1 and status in ('queued', 'running'))::int as jobs`,
		[executionId],
	);
	const row = result.rows[0];
	if (!row) throw new Error("no counts");
	return row;
}
