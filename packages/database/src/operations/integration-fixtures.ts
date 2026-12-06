// Dados fictícios e consultas de apoio dos testes de integração das operações. Os
// testes gravam por SQL direto, para não depender das operações que provam.
import {
	readJson,
	type JsonNode,
	type JsonReadResult,
} from "@flowops/workflow-engine";
import { setTimeout as delay } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import { GRAPH_MAX_DEPTH } from "./workflow-lock.js";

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
	table: "workflows" | "workflow_versions" | "jobs",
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
