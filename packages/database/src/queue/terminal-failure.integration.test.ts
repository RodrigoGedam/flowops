// Prova a falha terminal (ENG-S08, S10, S12, J11 e S15) dentro do withLease, como a
// 2.5b a chama. O lease é montado por SQL (leaseBySql), e o caso J14 pela
// captura está em capture.integration.test.ts.
//
// A fila é global: cada teste começa sem execuções, e o banco é só deste arquivo.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	activeRowsOf,
	advanceExecution,
	attemptsOf,
	executionStateOf,
	G3,
	jobsOf,
	leaseBySql,
	queueSnapshot,
	readGraph,
	stepErrorsOf,
	stepsOf,
	triggerAgain,
	triggeredExecution,
} from "../operations/integration-fixtures.js";
import { publishGraph } from "../operations/index.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { withLease } from "./lease.js";
import type { Lease } from "./results.js";
import {
	failStepTerminally,
	type TerminalOutcome,
} from "./terminal-failure.js";

// Outra versão do G1: o gatilho leva a um só nó, que não existe na versão 1.
const VERSION_2 = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "other", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "other" }]
}`;

describe("terminal failure", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		await database?.stop();
	});

	beforeEach(async () => {
		await database.pool.query("delete from executions");
	});

	// Falha a etapa do lease dentro do withLease e devolve o relógio da transação.
	async function failUnderLease(
		lease: Lease,
		outcome: TerminalOutcome,
	): Promise<string> {
		const result = await withLease(
			database.db,
			lease,
			async (tx, job, ts) => {
				await failStepTerminally(tx, job, ts, outcome);
				return ts;
			},
		);
		if (!result.ok) throw new Error("lease lost");
		return result.value;
	}

	it("fails the attempt, job, step and execution and skips the descendants (failed outcome)", async () => {
		const { pool } = database;
		const { executionId, jobId } = await triggeredExecution(
			database.db,
			pool,
		);
		const lease = await leaseBySql(pool, jobId);

		const ts = await failUnderLease(lease, {
			attempt: "failed",
			errorCode: "output_too_large",
		});

		expect(await attemptsOf(pool, executionId)).toEqual([
			{
				node_id: "t",
				number: 1,
				status: "failed",
				error_code: "output_too_large",
				started_at: expect.any(String) as unknown,
				finished_at: expect.any(String) as unknown,
			},
		]);
		expect(await jobsOf(pool, executionId)).toEqual([
			expect.objectContaining({
				node_id: "t",
				status: "failed",
				attempt_count: 1,
				lease_token: null,
				locked_until: null,
			}),
		]);
		expect(await stepsOf(pool, executionId)).toEqual([
			{
				node_id: "is_priority",
				status: "skipped",
				skip_reason: "upstream_failed",
				error_code: null,
			},
			{
				node_id: "set_priority",
				status: "skipped",
				skip_reason: "upstream_failed",
				error_code: null,
			},
			{
				node_id: "t",
				status: "failed",
				skip_reason: null,
				error_code: "output_too_large",
			},
		]);
		expect(await activeRowsOf(pool, executionId)).toEqual({
			steps: 0,
			jobs: 0,
		});
		// Outro código deixa o campo e o caminho nulos.
		expect(await stepErrorsOf(pool, executionId)).toContainEqual({
			node_id: "t",
			error_code: "output_too_large",
			error_field: null,
			error_path: null,
		});
		// Tentativa e execução terminam no mesmo instante, o relógio da transação.
		const execution = await executionStateOf(pool, executionId);
		expect(execution.status).toBe("failed");
		const same = await pool.query<{ same: boolean }>(
			`select e.finished_at = $2::timestamptz and a.finished_at = $2::timestamptz as same
			from executions e
			join execution_steps s on s.execution_id = e.id
			join step_attempts a on a.step_id = s.id
			where e.id = $1`,
			[executionId, ts],
		);
		expect(same.rows).toEqual([{ same: true }]);
	});

	it("marks the attempt abandoned and the step step_attempts_exhausted (abandoned outcome)", async () => {
		const { pool } = database;
		const { executionId, jobId } = await triggeredExecution(
			database.db,
			pool,
		);
		const lease = await leaseBySql(pool, jobId);

		await failUnderLease(lease, { attempt: "abandoned" });

		expect(await attemptsOf(pool, executionId)).toEqual([
			expect.objectContaining({
				number: 1,
				status: "abandoned",
				error_code: "lease_expired",
			}),
		]);
		expect(await stepsOf(pool, executionId)).toContainEqual({
			node_id: "t",
			status: "failed",
			skip_reason: null,
			error_code: "step_attempts_exhausted",
		});
		expect(await executionStateOf(pool, executionId)).toMatchObject({
			status: "failed",
		});
	});

	// A folha é o `summary` do G3. O campo e o caminho são os da configuração dele
	// (`matched` ← `$steps.c.result`), diferentes dos do teste do recordStepResult,
	// para que um valor fixo gravado no lugar do recebido reprove (FLOW-25B-03).
	it("fails a leaf with no descendants and stores its field and path", async () => {
		const { pool } = database;
		const { executionId } = await triggeredExecution(database.db, pool, G3);
		const jobId = await advanceExecution(pool, executionId, "summary", {
			succeeded: [
				{ nodeId: "t", output: "{}" },
				{ nodeId: "c", output: '{"result": true}' },
				{ nodeId: "high", output: '{"orderId": "A-1"}' },
			],
			skipped: [{ nodeId: "normal", reason: "branch_not_taken" }],
		});
		const lease = await leaseBySql(pool, jobId);

		await failUnderLease(lease, {
			attempt: "failed",
			errorCode: "transform_path_missing",
			field: "matched",
			path: "$steps.c.result",
		});

		expect(await stepsOf(pool, executionId)).toEqual([
			expect.objectContaining({ node_id: "c", status: "succeeded" }),
			expect.objectContaining({ node_id: "high", status: "succeeded" }),
			expect.objectContaining({
				node_id: "normal",
				status: "skipped",
				skip_reason: "branch_not_taken",
			}),
			{
				node_id: "summary",
				status: "failed",
				skip_reason: null,
				error_code: "transform_path_missing",
			},
			expect.objectContaining({ node_id: "t", status: "succeeded" }),
		]);
		// O campo e o caminho do ENG-T04 ficam só na etapa que falhou.
		const none = { error_code: null, error_field: null, error_path: null };
		expect(await stepErrorsOf(pool, executionId)).toEqual([
			{ node_id: "c", ...none },
			{ node_id: "high", ...none },
			{ node_id: "normal", ...none },
			{
				node_id: "summary",
				error_code: "transform_path_missing",
				error_field: "matched",
				error_path: "$steps.c.result",
			},
			{ node_id: "t", ...none },
		]);
		expect(await executionStateOf(pool, executionId)).toMatchObject({
			status: "failed",
		});
		expect(await activeRowsOf(pool, executionId)).toEqual({
			steps: 0,
			jobs: 0,
		});
	});

	it("keeps branch_not_taken on the other branch of G3", async () => {
		const { pool } = database;
		const { executionId } = await triggeredExecution(database.db, pool, G3);
		const jobId = await advanceExecution(pool, executionId, "high", {
			succeeded: [
				{ nodeId: "t", output: "{}" },
				{ nodeId: "c", output: '{"result": true}' },
			],
			skipped: [{ nodeId: "normal", reason: "branch_not_taken" }],
		});
		const lease = await leaseBySql(pool, jobId);

		await failUnderLease(lease, {
			attempt: "failed",
			errorCode: "transform_path_missing",
			field: "orderId",
			path: "order.id",
		});

		expect(await stepsOf(pool, executionId)).toEqual([
			expect.objectContaining({ node_id: "c", status: "succeeded" }),
			{
				node_id: "high",
				status: "failed",
				skip_reason: null,
				error_code: "transform_path_missing",
			},
			{
				node_id: "normal",
				status: "skipped",
				skip_reason: "branch_not_taken",
				error_code: null,
			},
			{
				node_id: "summary",
				status: "skipped",
				skip_reason: "upstream_failed",
				error_code: null,
			},
			expect.objectContaining({ node_id: "t", status: "succeeded" }),
		]);
		expect(await activeRowsOf(pool, executionId)).toEqual({
			steps: 0,
			jobs: 0,
		});
	});

	it("rejects and writes nothing when a sibling branch of G3 is still queued", async () => {
		const { pool } = database;
		const { executionId } = await triggeredExecution(database.db, pool, G3);
		// Estado inconsistente gravado direto: `c` concluiu com `true`, mas `normal`, do
		// ramo não escolhido, ficou `queued` em vez de `skipped`.
		const jobId = await advanceExecution(pool, executionId, "high", {
			succeeded: [
				{ nodeId: "t", output: "{}" },
				{ nodeId: "c", output: '{"result": true}' },
			],
		});
		const lease = await leaseBySql(pool, jobId);
		const before = await queueSnapshot(pool, executionId);

		await expect(
			failUnderLease(lease, {
				attempt: "failed",
				errorCode: "transform_path_missing",
				field: "orderId",
				path: "order.id",
			}),
		).rejects.toThrow("falha da execução");
		expect(await queueSnapshot(pool, executionId)).toEqual(before);
	});

	it("plans the skipped steps from the version pinned by the execution, not the latest one", async () => {
		const { pool, db } = database;
		const { organizationId, workflowId, executionId, jobId } =
			await triggeredExecution(db, pool);
		// Versão 2, publicada depois do disparo, com outro descendente de `t`.
		const published = await publishGraph(db, {
			organizationId,
			workflowId,
			graph: readGraph(VERSION_2),
			faultInjectionEnabled: true,
		});
		expect(published).toMatchObject({ ok: true, number: 2 });
		const lease = await leaseBySql(pool, jobId);

		await failUnderLease(lease, {
			attempt: "failed",
			errorCode: "output_too_large",
		});

		expect(await stepsOf(pool, executionId)).toEqual([
			expect.objectContaining({
				node_id: "is_priority",
				status: "skipped",
				skip_reason: "upstream_failed",
			}),
			expect.objectContaining({
				node_id: "set_priority",
				status: "skipped",
				skip_reason: "upstream_failed",
			}),
			expect.objectContaining({ node_id: "t", status: "failed" }),
		]);
		expect(await executionStateOf(pool, executionId)).toMatchObject({
			status: "failed",
		});
	});

	it("leaves another execution of the same workflow unchanged", async () => {
		const { pool, db } = database;
		const first = await triggeredExecution(db, pool);
		const second = await triggerAgain(
			db,
			pool,
			first.organizationId,
			first.workflowId,
		);
		await leaseBySql(pool, second.jobId);
		const lease = await leaseBySql(pool, first.jobId);
		const before = await queueSnapshot(pool, second.executionId);

		await failUnderLease(lease, {
			attempt: "failed",
			errorCode: "fault_injection_disabled",
		});

		expect(await executionStateOf(pool, first.executionId)).toMatchObject({
			status: "failed",
		});
		expect(await queueSnapshot(pool, second.executionId)).toEqual(before);
	});

	it("rejects and writes nothing when a descendant is not queued", async () => {
		const { pool } = database;
		const { executionId, jobId } = await triggeredExecution(
			database.db,
			pool,
		);
		const lease = await leaseBySql(pool, jobId);
		// Estado inconsistente gravado direto: um descendante já pulado.
		await pool.query(
			`update execution_steps set status = 'skipped', skip_reason = 'branch_not_taken'
			where execution_id = $1 and node_id = 'set_priority'`,
			[executionId],
		);
		const before = await queueSnapshot(pool, executionId);

		await expect(
			failUnderLease(lease, {
				attempt: "failed",
				errorCode: "output_too_large",
			}),
		).rejects.toThrow("etapas puladas");
		expect(await queueSnapshot(pool, executionId)).toEqual(before);
	});

	// Prova de tipos, conferida pelo `typecheck` (FLOW-25B-02). Os objetos ficam em
	// variáveis, com `as const`, porque um literal escrito direto já passaria pela
	// checagem de propriedades a mais; é a variável que exige o `never`. Cada
	// `@ts-expect-error` sem erro embaixo reprova o `typecheck`.
	it("types: field and path only with transform_path_missing", () => {
		const otherCode = {
			attempt: "failed",
			errorCode: "output_too_large",
			field: "orderId",
			path: "order.id",
		} as const;
		const abandonedWithPath = {
			attempt: "abandoned",
			field: "orderId",
			path: "order.id",
		} as const;
		const missingWithoutPath = {
			attempt: "failed",
			errorCode: "transform_path_missing",
		} as const;

		// @ts-expect-error: campo e caminho com outro código.
		const withOtherCode: TerminalOutcome = otherCode;
		// @ts-expect-error: campo e caminho com `abandoned`.
		const withAbandoned: TerminalOutcome = abandonedWithPath;
		// @ts-expect-error: `transform_path_missing` sem campo e caminho.
		const withoutPath: TerminalOutcome = missingWithoutPath;

		expect([withOtherCode, withAbandoned, withoutPath]).toHaveLength(3);
	});
});
