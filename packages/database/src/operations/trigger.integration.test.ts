// Prova, no banco real, o disparo sem concorrência: o que é gravado, a versão
// usada, o input JSON e as recusas da ENG-P12, cada uma sem gravar nada. A
// concorrência está em trigger-concurrency.integration.test.ts.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseConnection } from "../client.js";
import { safeErrorCode } from "../errors.js";
import { applyMigrations } from "../migrate.js";
import { closeWithin } from "../testing/close-within.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import {
	archiveWorkflow,
	publishGraph,
	triggerWorkflow,
	type Database,
} from "./index.js";
import {
	createOrganization,
	createWorkflow,
	G2,
	g1,
	readGraph,
	readInput,
	triggerCounts,
	versionsOf,
} from "./integration-fixtures.js";
import type { Pool } from "pg";

// Uma condição com um nó `fault_injection` em cada ramo. Na ordem do grafo, `zeta`
// vem antes de `alpha`, ao contrário da ordem alfabética.
const FAULT_IN_EACH_BRANCH = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "x", "operator": "exists", "value": true } },
		{ "id": "zeta", "type": "fault_injection", "config": { "fail_first_n_attempts": 0 } },
		{ "id": "alpha", "type": "fault_injection", "config": { "fail_first_n_attempts": 0 } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "alpha", "sourceOutput": "false" },
		{ "id": "e3", "source": "c", "target": "zeta", "sourceOutput": "true" }
	]
}`;

// O G1 com os nós em outra ordem: o gatilho `t` é o último. O primeiro job é o da
// raiz do plano, e não o do primeiro nó da lista.
const G1_TRIGGER_LAST = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "set_priority", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" }, "priority": { "value": "high" } } } },
		{ "id": "is_priority", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": 50000 } },
		{ "id": "t", "type": "manual_trigger", "config": {} }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "is_priority" },
		{ "id": "e2", "source": "is_priority", "target": "set_priority", "sourceOutput": "true" }
	]
}`;

// ENG-P07: 262.131 letras dão 262.145 bytes no JSON compacto, um acima do limite.
const TOO_LARGE = '{"padding":"' + "a".repeat(262_131) + '"}';
const TOO_LARGE_WITH_NUL = '{"padding":"' + "a".repeat(262_131) + '\\u0000"}';
const WITH_NUL = '{"note":"x\\u0000y"}';

type ExecutionRow = {
	version_id: string;
	status: string;
	trigger_kind: string;
	reprocessed_from: string | null;
	finished_at: Date | null;
	input_type: string;
	input_text: string;
};

async function executionOf(pool: Pool, id: string): Promise<ExecutionRow> {
	const result = await pool.query<ExecutionRow>(
		`select version_id, status, trigger_kind, reprocessed_from, finished_at,
			jsonb_typeof(input) as input_type, input::text as input_text
		from executions where id = $1`,
		[id],
	);
	const row = result.rows[0];
	if (!row) throw new Error("execution not found");
	return row;
}

async function stepsOf(pool: Pool, executionId: string) {
	const result = await pool.query<{ node_id: string; status: string }>(
		`select node_id, status from execution_steps
		where execution_id = $1 order by node_id`,
		[executionId],
	);
	return result.rows;
}

async function jobsOf(pool: Pool, executionId: string) {
	const result = await pool.query<{
		node_id: string;
		status: string;
		attempt_count: number;
		lease_token: string | null;
		locked_until: Date | null;
		has_run_at: boolean;
	}>(
		`select node_id, status, attempt_count, lease_token, locked_until,
			run_at is not null as has_run_at
		from jobs where execution_id = $1`,
		[executionId],
	);
	return result.rows;
}

describe("triggerWorkflow", () => {
	let database: TestDatabase;
	let organizationId: string;

	beforeAll(async () => {
		database = await startTestDatabase();
		organizationId = await createOrganization(database.pool);
	});

	afterAll(async () => {
		await database?.stop();
	});

	function publish(
		workflowId: string,
		text: string,
		faultInjectionEnabled = false,
		organization = organizationId,
		db: Database = database.db,
	) {
		return publishGraph(db, {
			organizationId: organization,
			workflowId,
			graph: readGraph(text),
			faultInjectionEnabled,
		});
	}

	function trigger(
		workflowId: string,
		inputText = "{}",
		faultInjectionEnabled = false,
		organization = organizationId,
		db: Database = database.db,
	) {
		return triggerWorkflow(db, {
			organizationId: organization,
			workflowId,
			input: readInput(inputText),
			faultInjectionEnabled,
		});
	}

	async function publishedWorkflow(
		text = g1(),
		faultInjectionEnabled = false,
	): Promise<string> {
		const workflowId = await createWorkflow(database.pool, organizationId);
		expect(
			await publish(workflowId, text, faultInjectionEnabled),
		).toMatchObject({ ok: true });
		return workflowId;
	}

	describe("writes", () => {
		it("G1 creates a queued manual execution, 3 queued steps and the job of t", async () => {
			const workflowId = await publishedWorkflow();
			const input = '{"order":{"id":"A-1","total_cents":75000}}';

			const result = await trigger(workflowId, input);

			if (!result.ok) throw new Error(`refused: ${result.code}`);
			const [version] = await versionsOf(database.pool, workflowId);
			expect(result.versionId).toBe(version?.id);
			expect(
				await executionOf(database.pool, result.executionId),
			).toEqual({
				version_id: version?.id,
				status: "queued",
				trigger_kind: "manual",
				reprocessed_from: null,
				finished_at: null,
				input_type: "object",
				input_text: '{"order": {"id": "A-1", "total_cents": 75000}}',
			});
			expect(await stepsOf(database.pool, result.executionId)).toEqual([
				{ node_id: "is_priority", status: "queued" },
				{ node_id: "set_priority", status: "queued" },
				{ node_id: "t", status: "queued" },
			]);
			expect(await jobsOf(database.pool, result.executionId)).toEqual([
				{
					node_id: "t",
					status: "queued",
					attempt_count: 0,
					lease_token: null,
					locked_until: null,
					has_run_at: true,
				},
			]);
		});

		it("uses the latest version, and a later publication does not change the execution", async () => {
			const workflowId = await publishedWorkflow();
			const second = await publish(workflowId, g1("60000"));
			if (!second.ok) throw new Error("second publication refused");

			const result = await trigger(workflowId);
			if (!result.ok) throw new Error(`refused: ${result.code}`);
			expect(result.versionId).toBe(second.versionId);

			expect(await publish(workflowId, g1("70000"))).toMatchObject({
				ok: true,
				number: 3,
			});
			const execution = await executionOf(
				database.pool,
				result.executionId,
			);
			expect(execution.version_id).toBe(second.versionId);
		});

		it("creates the job of t when the trigger is not the first node", async () => {
			const workflowId = await publishedWorkflow(G1_TRIGGER_LAST);

			const result = await trigger(workflowId);

			if (!result.ok) throw new Error(`refused: ${result.code}`);
			expect(await stepsOf(database.pool, result.executionId)).toEqual([
				{ node_id: "is_priority", status: "queued" },
				{ node_id: "set_priority", status: "queued" },
				{ node_id: "t", status: "queued" },
			]);
			expect(await jobsOf(database.pool, result.executionId)).toEqual([
				expect.objectContaining({
					node_id: "t",
					status: "queued",
					attempt_count: 0,
				}),
			]);
		});

		it("uses the highest number when created_at is in the reverse order", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			// As versões são imutáveis (trigger da 0002): entram já com as datas, sem
			// UPDATE. A de número 2 é inserida primeiro e com data anterior à da 1, então
			// nem o created_at nem o UUIDv7 do id seguem a ordem do number.
			async function insertVersion(
				number: number,
				createdAt: string,
			): Promise<string> {
				const inserted = await database.pool.query<{ id: string }>(
					`insert into workflow_versions
						(organization_id, workflow_id, number, graph, created_at)
					values ($1, $2, $3, $4::jsonb, $5) returning id`,
					[organizationId, workflowId, number, g1(), createdAt],
				);
				const id = inserted.rows[0]?.id;
				if (id === undefined) throw new Error("insert returned no id");
				return id;
			}
			const second = await insertVersion(2, "2026-01-01T00:00:00Z");
			await insertVersion(1, "2026-01-02T00:00:00Z");

			const result = await trigger(workflowId);

			if (!result.ok) throw new Error(`refused: ${result.code}`);
			expect(result.versionId).toBe(second);
			const execution = await executionOf(
				database.pool,
				result.executionId,
			);
			expect(execution.version_id).toBe(second);
		});

		it("triggers G2 with the flag on", async () => {
			const workflowId = await publishedWorkflow(G2, true);

			const result = await trigger(workflowId, "{}", true);

			if (!result.ok) throw new Error(`refused: ${result.code}`);
			expect(await stepsOf(database.pool, result.executionId)).toEqual([
				{ node_id: "after", status: "queued" },
				{ node_id: "flaky", status: "queued" },
				{ node_id: "t", status: "queued" },
			]);
			expect(await jobsOf(database.pool, result.executionId)).toEqual([
				expect.objectContaining({ node_id: "t", status: "queued" }),
			]);
		});

		it.each([
			["JSON null", "null", "null", "null"],
			["a JSON string", '"text"', "string", '"text"'],
			["a number", "-0.5", "number", "-0.5"],
			["an empty array", "[]", "array", "[]"],
		])(
			"stores %s as that JSON value",
			async (_label, inputText, type, text) => {
				const workflowId = await publishedWorkflow();

				const result = await trigger(workflowId, inputText);

				if (!result.ok) throw new Error(`refused: ${result.code}`);
				const execution = await executionOf(
					database.pool,
					result.executionId,
				);
				expect([execution.input_type, execution.input_text]).toEqual([
					type,
					text,
				]);
			},
		);

		it("stores a __proto__ key as data", async () => {
			const workflowId = await publishedWorkflow();

			const result = await trigger(
				workflowId,
				'{"__proto__":{"admin":true}}',
			);

			if (!result.ok) throw new Error(`refused: ${result.code}`);
			const execution = await executionOf(
				database.pool,
				result.executionId,
			);
			expect(execution.input_text).toBe('{"__proto__": {"admin": true}}');
		});
	});

	describe("refusals", () => {
		// Cada recusa é conferida contra o total de execuções, etapas e jobs do banco.
		async function expectRefusal(
			run: () => Promise<unknown>,
			expected: unknown,
		): Promise<void> {
			const before = await triggerCounts(database.pool);
			expect(await run()).toEqual(expected);
			expect(await triggerCounts(database.pool)).toEqual(before);
		}

		it("answers the same for an unknown ID and a workflow of another organization", async () => {
			const otherOrganization = await createOrganization(database.pool);
			const otherWorkflow = await createWorkflow(
				database.pool,
				otherOrganization,
			);
			expect(
				await publish(otherWorkflow, g1(), false, otherOrganization),
			).toMatchObject({ ok: true });
			const notFound = { ok: false, code: "workflow_not_found" };

			await expectRefusal(() => trigger(randomUUID()), notFound);
			await expectRefusal(() => trigger(otherWorkflow), notFound);
			// O workflow existe e é disparável na própria organização.
			expect(
				await trigger(otherWorkflow, "{}", false, otherOrganization),
			).toMatchObject({ ok: true });
		});

		it("refuses a draft-only workflow, and the same workflow archived", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			await expectRefusal(() => trigger(workflowId), {
				ok: false,
				code: "workflow_not_published",
			});

			await archiveWorkflow(database.db, { organizationId, workflowId });
			await expectRefusal(() => trigger(workflowId), {
				ok: false,
				code: "workflow_archived",
			});
		});

		it("archived, flag off and a too large input: workflow_archived", async () => {
			const workflowId = await publishedWorkflow(G2, true);
			await archiveWorkflow(database.db, { organizationId, workflowId });

			await expectRefusal(() => trigger(workflowId, TOO_LARGE, false), {
				ok: false,
				code: "workflow_archived",
			});
		});

		it("flag off and an input with U+0000: fault_injection_disabled", async () => {
			const workflowId = await publishedWorkflow(G2, true);

			await expectRefusal(() => trigger(workflowId, WITH_NUL, false), {
				ok: false,
				code: "fault_injection_disabled",
				nodeIds: ["flaky"],
			});
		});

		it("lists the fault_injection nodes of every branch in graph order", async () => {
			const workflowId = await publishedWorkflow(
				FAULT_IN_EACH_BRANCH,
				true,
			);

			await expectRefusal(() => trigger(workflowId, "{}", false), {
				ok: false,
				code: "fault_injection_disabled",
				nodeIds: ["zeta", "alpha"],
			});
			// Com a flag ligada, a mesma versão é disparada.
			expect(await trigger(workflowId, "{}", true)).toMatchObject({
				ok: true,
			});
		});

		it("flag on and a too large input with U+0000: input_too_large", async () => {
			const workflowId = await publishedWorkflow(G2, true);

			await expectRefusal(
				() => trigger(workflowId, TOO_LARGE_WITH_NUL, true),
				{ ok: false, code: "input_too_large" },
			);
		});

		it("returns the ENG-P10 and P11 errors together", async () => {
			const workflowId = await publishedWorkflow();

			await expectRefusal(
				() =>
					trigger(
						workflowId,
						'{"note":"x\\u0000y","n":9007199254740992}',
					),
				{
					ok: false,
					code: "input_invalid",
					errors: [
						{
							ruleId: "ENG-P10",
							code: "input_unicode_invalid",
							pointer: "/note",
						},
						{
							ruleId: "ENG-P11",
							code: "input_integer_unsafe",
							pointer: "/n",
						},
					],
				},
			);
		});
	});

	// ENG-J02. Um banco próprio, em que um trigger faz o banco recusar todo INSERT em
	// `jobs`: o disparo grava a execução e as etapas, falha no job e desfaz tudo.
	describe("all or nothing", () => {
		let failing: DatabaseConnection | undefined;

		beforeAll(async () => {
			await database.pool.query("create database flowops_job_failure");
			const url = new URL(database.connectionString);
			url.pathname = "/flowops_job_failure";
			failing = createDatabase(url.toString());
			await applyMigrations(failing.pool);
			await failing.pool.query(
				`create function public.jobs_reject_insert() returns trigger
				language plpgsql as $$
				begin
					raise exception 'forced job failure' using errcode = 'check_violation';
				end;
				$$`,
			);
			await failing.pool.query(
				`create trigger jobs_reject_insert_trg before insert on public.jobs
				for each row execute function public.jobs_reject_insert()`,
			);
		});

		afterAll(async () => {
			if (failing) await closeWithin(failing.close);
		});

		it("a database failure on the job insert leaves no execution and no step", async () => {
			if (!failing) throw new Error("database not ready");
			const { pool, db } = failing;
			const organization = await createOrganization(pool);
			const workflowId = await createWorkflow(pool, organization);
			expect(
				await publish(workflowId, g1(), false, organization, db),
			).toMatchObject({ ok: true });

			const error = await trigger(
				workflowId,
				"{}",
				false,
				organization,
				db,
			).then(
				() => undefined,
				(reason: unknown) => reason,
			);

			expect(safeErrorCode(error)).toBe("23514");
			expect(await triggerCounts(pool)).toEqual({
				executions: 0,
				steps: 0,
				jobs: 0,
			});
		});
	});
});
