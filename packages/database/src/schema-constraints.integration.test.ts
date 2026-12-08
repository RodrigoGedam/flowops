// Prova, no banco real, as invariantes do schema da 2.3a e da tabela `jobs` (2.4a):
// isolamento por organização, CHECK, unicidade, versão imutável, rascunho em bytes e
// retenção. Tudo é SQL direto,
// porque o que se prova aqui é a regra do próprio banco, e não os tipos do Drizzle.
import type { PoolClient } from "pg";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "vitest";
import { startTestDatabase, type TestDatabase } from "./testing/index.js";

// Valor de uma coluna: um literal, um JSON (gravado como jsonb) ou um trecho de SQL.
type Value = string | number | null | { json: string } | { sql: string };
type Values = Record<string, Value>;

type Fixture = {
	orgA: string;
	orgB: string;
	workflowA: string;
	otherWorkflowA: string;
	workflowB: string;
	versionA: string;
	versionB: string;
	executionA: string;
	executionB: string;
	stepA: string;
	stepB: string;
};

// SQLSTATEs usados nas provas.
const FOREIGN_KEY_VIOLATION = "23503";
const NOT_NULL_VIOLATION = "23502";
const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const FEATURE_NOT_SUPPORTED = "0A000";
// Código próprio da versão imutável (ver a migration 0002).
const IMMUTABLE_VERSION = "IM001";

async function insertRow(
	client: PoolClient,
	table: string,
	values: Values,
): Promise<string> {
	const columns = Object.keys(values);
	const params: unknown[] = [];
	const placeholders = columns.map((column) => {
		const value = values[column];
		if (value !== null && typeof value === "object") {
			if ("sql" in value) {
				return value.sql;
			}
			params.push(value.json);
			return `$${params.length}::jsonb`;
		}
		params.push(value);
		return `$${params.length}`;
	});
	const result = await client.query<{ id: string }>(
		`insert into ${table} (${columns.join(", ")})
		values (${placeholders.join(", ")}) returning id`,
		params,
	);
	const id = result.rows[0]?.id;
	if (id === undefined) {
		throw new Error(`insert into ${table} returned no id`);
	}
	return id;
}

// Roda um comando num SAVEPOINT e o desfaz no fim. Uma falha dentro de uma transação
// a deixaria abortada; o ponto de retorno mantém o resto do teste utilizável. Devolve
// o erro, ou `undefined` se o comando passou.
async function attempt(
	client: PoolClient,
	run: () => Promise<unknown>,
): Promise<unknown> {
	await client.query("savepoint attempt");
	try {
		await run();
		return undefined;
	} catch (error) {
		return error;
	} finally {
		await client.query("rollback to savepoint attempt");
	}
}

async function expectRefused(
	client: PoolClient,
	run: () => Promise<unknown>,
	expected: { code: string; constraint?: string },
): Promise<void> {
	const error = await attempt(client, run);
	expect(error, "o banco deveria recusar o comando").toBeDefined();
	expect(error).toMatchObject(expected);
}

async function seed(client: PoolClient): Promise<Fixture> {
	const orgA = await insertRow(client, "organizations", {
		name: "Fictitious Org A",
	});
	const orgB = await insertRow(client, "organizations", {
		name: "Fictitious Org B",
	});
	const workflow = (organization: string, name: string) =>
		insertRow(client, "workflows", {
			organization_id: organization,
			name,
			draft_graph: "{}",
			draft_layout: "{}",
		});
	const workflowA = await workflow(orgA, "Workflow A");
	const otherWorkflowA = await workflow(orgA, "Other workflow A");
	const workflowB = await workflow(orgB, "Workflow B");
	const version = (organization: string, workflowId: string) =>
		insertRow(client, "workflow_versions", {
			organization_id: organization,
			workflow_id: workflowId,
			number: 1,
			graph: { json: '{"nodes":[]}' },
		});
	const versionA = await version(orgA, workflowA);
	const versionB = await version(orgB, workflowB);
	const execution = (
		organization: string,
		workflowId: string,
		versionId: string,
	) =>
		insertRow(client, "executions", {
			organization_id: organization,
			workflow_id: workflowId,
			version_id: versionId,
			status: "queued",
			trigger_kind: "manual",
			input: { json: "{}" },
		});
	const executionA = await execution(orgA, workflowA, versionA);
	const executionB = await execution(orgB, workflowB, versionB);
	const step = (organization: string, executionId: string) =>
		insertRow(client, "execution_steps", {
			organization_id: organization,
			execution_id: executionId,
			node_id: "seed_node",
			status: "queued",
		});
	return {
		orgA,
		orgB,
		workflowA,
		otherWorkflowA,
		workflowB,
		versionA,
		versionB,
		executionA,
		executionB,
		stepA: await step(orgA, executionA),
		stepB: await step(orgB, executionB),
	};
}

describe("schema constraints", () => {
	let database: TestDatabase;
	let client: PoolClient;
	let fx: Fixture;

	beforeAll(async () => {
		database = await startTestDatabase();
		client = await database.pool.connect();
	});

	afterAll(async () => {
		client?.release();
		await database?.stop();
	});

	// Cada teste roda numa transação desfeita no fim: nada vaza para o seguinte.
	// (Testes de banco não usam TRUNCATE para limpar; ver a nota técnica da 2.3a.)
	beforeEach(async () => {
		await client.query("begin");
		fx = await seed(client);
	});

	afterEach(async () => {
		await client.query("rollback");
	});

	describe("draft text", () => {
		// ADR 0006: o rascunho é `text` e volta byte a byte. Sem U+0000 nem surrogate
		// isolado: a P18 os recusa antes de chegar ao banco.
		const graph =
			'{"z":1e-20000,  "a" :\n\t[1.0, 1E+2],\r\n"é😀漢":"ünï\\u00e9"}\n';
		const layout = '\n  {"y":{"x":[ ]},"b":0.10}  \n';

		it("returns draft_graph and draft_layout byte by byte", async () => {
			const id = await insertRow(client, "workflows", {
				organization_id: fx.orgA,
				name: "Draft workflow",
				draft_graph: graph,
				draft_layout: layout,
			});

			// `convert_to` devolve os bytes UTF-8 que o banco guarda; o texto lido pelo
			// driver também é comparado, para pegar uma perda na ida ou na volta.
			const result = await client.query<{
				graph: string;
				layout: string;
				graph_bytes: Buffer;
				layout_bytes: Buffer;
			}>(
				`select draft_graph as graph, draft_layout as layout,
					convert_to(draft_graph, 'UTF8') as graph_bytes,
					convert_to(draft_layout, 'UTF8') as layout_bytes
				from workflows where id = $1`,
				[id],
			);
			const row = result.rows[0];

			expect(row?.graph_bytes.equals(Buffer.from(graph, "utf8"))).toBe(
				true,
			);
			expect(row?.layout_bytes.equals(Buffer.from(layout, "utf8"))).toBe(
				true,
			);
			expect(
				Buffer.from(row?.graph ?? "", "utf8").equals(
					Buffer.from(graph, "utf8"),
				),
			).toBe(true);
			expect(
				Buffer.from(row?.layout ?? "", "utf8").equals(
					Buffer.from(layout, "utf8"),
				),
			).toBe(true);
		});
	});

	describe("organization isolation", () => {
		it("refuses a version tied to a workflow of another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "workflow_versions", {
						organization_id: fx.orgB,
						workflow_id: fx.workflowA,
						number: 2,
						graph: { json: "{}" },
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "workflow_versions_workflow_fk",
				},
			);
		});

		it("refuses an execution tied to a workflow of another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "executions", {
						organization_id: fx.orgB,
						workflow_id: fx.workflowA,
						version_id: fx.versionA,
						status: "queued",
						trigger_kind: "manual",
						input: { json: "{}" },
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "executions_workflow_fk",
				},
			);
		});

		it("refuses an execution tied to a version of another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "executions", {
						organization_id: fx.orgB,
						workflow_id: fx.workflowB,
						version_id: fx.versionA,
						status: "queued",
						trigger_kind: "manual",
						input: { json: "{}" },
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "executions_version_fk",
				},
			);
		});

		it("refuses an execution that points to the version of another workflow of the same organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "executions", {
						organization_id: fx.orgA,
						workflow_id: fx.otherWorkflowA,
						version_id: fx.versionA,
						status: "queued",
						trigger_kind: "manual",
						input: { json: "{}" },
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "executions_version_fk",
				},
			);
		});

		it("refuses a reprocessed execution whose origin is in another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "executions", {
						organization_id: fx.orgB,
						workflow_id: fx.workflowB,
						version_id: fx.versionB,
						status: "queued",
						trigger_kind: "reprocess",
						reprocessed_from: fx.executionA,
						input: { json: "{}" },
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "executions_reprocessed_from_fk",
				},
			);
		});

		it("accepts a reprocessed execution whose origin is in the same organization", async () => {
			const id = await insertRow(client, "executions", {
				organization_id: fx.orgA,
				workflow_id: fx.workflowA,
				version_id: fx.versionA,
				status: "queued",
				trigger_kind: "reprocess",
				reprocessed_from: fx.executionA,
				input: { json: "{}" },
			});

			expect(id).toMatch(/^[0-9a-f-]{36}$/);
		});

		it("refuses a step tied to an execution of another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "execution_steps", {
						organization_id: fx.orgB,
						execution_id: fx.executionA,
						node_id: "other_org",
						status: "queued",
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "execution_steps_execution_fk",
				},
			);
		});

		it("refuses an attempt tied to a step of another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "step_attempts", {
						organization_id: fx.orgB,
						step_id: fx.stepA,
						number: 1,
						status: "running",
						started_at: { sql: "now()" },
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "step_attempts_step_fk",
				},
			);
		});

		it("refuses a job tied to a step of another organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "jobs", {
						...baseValues("jobs"),
						organization_id: fx.orgB,
					}),
				{ code: FOREIGN_KEY_VIOLATION, constraint: "jobs_step_fk" },
			);
			// O mesmo job, na organização da etapa, entra.
			expect(
				await attempt(client, () =>
					insertRow(client, "jobs", baseValues("jobs")),
				),
			).toBeUndefined();
		});

		it("refuses a workflow tied to a missing organization", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "workflows", {
						organization_id: "00000000-0000-7000-8000-000000000000",
						name: "Orphan",
						draft_graph: "{}",
						draft_layout: "{}",
					}),
				{
					code: FOREIGN_KEY_VIOLATION,
					constraint: "workflows_organization_fk",
				},
			);
		});

		it("refuses to delete a workflow that has versions", async () => {
			await expectRefused(
				client,
				() =>
					client.query("delete from workflows where id = $1", [
						fx.workflowA,
					]),
				{ code: FOREIGN_KEY_VIOLATION },
			);
		});
	});

	describe("version immutability", () => {
		async function versions(): Promise<string> {
			const result = await client.query<{ rows: string }>(
				`select coalesce(json_agg(v order by v.id), '[]')::text as rows
				from workflow_versions v`,
			);
			return result.rows[0]?.rows ?? "";
		}

		it.each([
			["UPDATE", "update workflow_versions set graph = '{}'::jsonb"],
			["DELETE", "delete from workflow_versions"],
			[
				"TRUNCATE workflow_versions CASCADE",
				"truncate workflow_versions cascade",
			],
			["TRUNCATE workflows CASCADE", "truncate workflows cascade"],
		])(
			"refuses %s with SQLSTATE IM001 and keeps the rows",
			async (_, text) => {
				const before = await versions();
				expect(before).not.toBe("[]");

				const error = await attempt(client, () => client.query(text));

				expect(error).toMatchObject({
					code: IMMUTABLE_VERSION,
					// A mensagem não traz dado da linha.
					message: "workflow_versions is immutable",
				});
				expect(await versions()).toBe(before);
			},
		);

		it("refuses a plain TRUNCATE of workflow_versions with 0A000, before the trigger", async () => {
			await expectRefused(
				client,
				() => client.query("truncate workflow_versions"),
				{ code: FEATURE_NOT_SUPPORTED },
			);
		});

		it("refuses a repeated (workflow_id, number)", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "workflow_versions", {
						organization_id: fx.orgA,
						workflow_id: fx.workflowA,
						number: 1,
						graph: { json: "{}" },
					}),
				{
					code: UNIQUE_VIOLATION,
					constraint: "workflow_versions_workflow_number_key",
				},
			);
		});

		it("accepts the next number and refuses number 0", async () => {
			const next = await insertRow(client, "workflow_versions", {
				organization_id: fx.orgA,
				workflow_id: fx.workflowA,
				number: 2,
				graph: { json: "[1, 2]" },
			});
			expect(next).toMatch(/^[0-9a-f-]{36}$/);

			await expectRefused(
				client,
				() =>
					insertRow(client, "workflow_versions", {
						organization_id: fx.orgA,
						workflow_id: fx.workflowA,
						number: 0,
						graph: { json: "{}" },
					}),
				{
					code: CHECK_VIOLATION,
					constraint: "workflow_versions_number_check",
				},
			);
		});
	});

	// Cada caso insere uma linha com os valores-base da tabela, mais os `values` do
	// caso. Os que têm `refused` violam a restrição indicada; os demais são válidos.
	type Case = {
		label: string;
		table: "executions" | "execution_steps" | "step_attempts" | "jobs";
		values: Values;
		refused?: { code: string; constraint?: string };
	};
	const check = (constraint: string) => ({
		code: CHECK_VIOLATION,
		constraint,
	});
	const now = { sql: "now()" };
	const longNode = "n".repeat(64);
	const tooLongNode = "n".repeat(65);
	const origin = "00000000-0000-7000-8000-0000000000aa";
	const lease = "00000000-0000-7000-8000-0000000000bb";

	const cases: Case[] = [
		// executions.status
		{
			label: "execution status queued",
			table: "executions",
			values: { status: "queued" },
		},
		{
			label: "execution status running",
			table: "executions",
			values: { status: "running" },
		},
		{
			label: "execution status succeeded with finished_at",
			table: "executions",
			values: { status: "succeeded", finished_at: now },
		},
		{
			label: "execution status failed with finished_at",
			table: "executions",
			values: { status: "failed", finished_at: now },
		},
		{
			label: "execution status canceled",
			table: "executions",
			values: { status: "canceled" },
			refused: check("executions_status_check"),
		},
		// executions.trigger_kind
		{
			label: "execution trigger_kind schedule",
			table: "executions",
			values: { trigger_kind: "schedule" },
			refused: check("executions_trigger_kind_check"),
		},
		// executions.finished_at coerente com o estado
		{
			label: "execution succeeded without finished_at",
			table: "executions",
			values: { status: "succeeded" },
			refused: check("executions_finished_at_check"),
		},
		{
			label: "execution failed without finished_at",
			table: "executions",
			values: { status: "failed" },
			refused: check("executions_finished_at_check"),
		},
		{
			label: "execution running with finished_at",
			table: "executions",
			values: { status: "running", finished_at: now },
			refused: check("executions_finished_at_check"),
		},
		{
			label: "execution queued with finished_at",
			table: "executions",
			values: { finished_at: now },
			refused: check("executions_finished_at_check"),
		},
		// executions.reprocessed_from
		{
			label: "manual execution with reprocessed_from",
			table: "executions",
			values: { reprocessed_from: "$executionA" },
			refused: check("executions_reprocessed_from_kind_check"),
		},
		{
			label: "reprocess execution with reprocessed_from",
			table: "executions",
			values: {
				trigger_kind: "reprocess",
				reprocessed_from: "$executionA",
			},
		},
		{
			label: "reprocess execution whose origin was removed (null)",
			table: "executions",
			values: { trigger_kind: "reprocess", reprocessed_from: null },
		},
		{
			label: "execution reprocessed from itself",
			table: "executions",
			values: {
				id: origin,
				trigger_kind: "reprocess",
				reprocessed_from: origin,
			},
			refused: check("executions_reprocessed_from_self_check"),
		},
		// executions.input
		{
			label: "execution with the JSON null as input",
			table: "executions",
			values: { input: { json: "null" } },
		},
		{
			label: "execution with the SQL NULL as input",
			table: "executions",
			values: { input: null },
			refused: { code: NOT_NULL_VIOLATION },
		},
		// execution_steps.status
		{
			label: "step status queued",
			table: "execution_steps",
			values: { status: "queued" },
		},
		{
			label: "step status running",
			table: "execution_steps",
			values: { status: "running" },
		},
		{
			label: "step status canceled",
			table: "execution_steps",
			values: { status: "canceled" },
			refused: check("execution_steps_status_check"),
		},
		// execution_steps.node_id (G02)
		{
			label: "step node_id with letters, digits, _ and -",
			table: "execution_steps",
			values: { node_id: "aZ_9-x" },
		},
		{
			label: "step node_id with 64 characters",
			table: "execution_steps",
			values: { node_id: longNode },
		},
		{
			label: "step node_id empty",
			table: "execution_steps",
			values: { node_id: "" },
			refused: check("execution_steps_node_id_check"),
		},
		{
			label: "step node_id with 65 characters",
			table: "execution_steps",
			values: { node_id: tooLongNode },
			refused: check("execution_steps_node_id_check"),
		},
		{
			label: "step node_id with a space",
			table: "execution_steps",
			values: { node_id: "a b" },
			refused: check("execution_steps_node_id_check"),
		},
		{
			label: "step node_id with a dot",
			table: "execution_steps",
			values: { node_id: "a.b" },
			refused: check("execution_steps_node_id_check"),
		},
		{
			label: "step node_id with an accent",
			table: "execution_steps",
			values: { node_id: "nó" },
			refused: check("execution_steps_node_id_check"),
		},
		{
			label: "step node_id ending with a newline",
			table: "execution_steps",
			values: { node_id: "abc\n" },
			refused: check("execution_steps_node_id_check"),
		},
		// execution_steps.skip_reason
		{
			label: "skipped step with branch_not_taken",
			table: "execution_steps",
			values: { status: "skipped", skip_reason: "branch_not_taken" },
		},
		{
			label: "skipped step with upstream_failed",
			table: "execution_steps",
			values: { status: "skipped", skip_reason: "upstream_failed" },
		},
		{
			label: "skipped step without skip_reason",
			table: "execution_steps",
			values: { status: "skipped" },
			refused: check("execution_steps_skip_reason_state_check"),
		},
		{
			label: "queued step with skip_reason",
			table: "execution_steps",
			values: { skip_reason: "branch_not_taken" },
			refused: check("execution_steps_skip_reason_state_check"),
		},
		{
			label: "skipped step with an unknown skip_reason",
			table: "execution_steps",
			values: { status: "skipped", skip_reason: "other" },
			refused: check("execution_steps_skip_reason_check"),
		},
		// execution_steps.output
		{
			label: "succeeded step with an output",
			table: "execution_steps",
			values: { status: "succeeded", output: { json: '{"total":1}' } },
		},
		{
			label: "succeeded step with the JSON null as output",
			table: "execution_steps",
			values: { status: "succeeded", output: { json: "null" } },
		},
		{
			label: "succeeded step without output",
			table: "execution_steps",
			values: { status: "succeeded" },
			refused: check("execution_steps_output_state_check"),
		},
		{
			label: "queued step with an output",
			table: "execution_steps",
			values: { output: { json: "{}" } },
			refused: check("execution_steps_output_state_check"),
		},
		// execution_steps.error_code
		{
			label: "failed step with an error_code",
			table: "execution_steps",
			values: { status: "failed", error_code: "fault_injected" },
		},
		{
			label: "failed step without error_code",
			table: "execution_steps",
			values: { status: "failed" },
			refused: check("execution_steps_error_code_state_check"),
		},
		{
			label: "queued step with an error_code",
			table: "execution_steps",
			values: { error_code: "fault_injected" },
			refused: check("execution_steps_error_code_state_check"),
		},
		{
			label: "failed step with a malformed error_code",
			table: "execution_steps",
			values: { status: "failed", error_code: "FaultInjected" },
			refused: check("execution_steps_error_code_check"),
		},
		// execution_steps.error_field e error_path (ENG-T04, 2.5b)
		{
			label: "transform_path_missing with error_field and error_path",
			table: "execution_steps",
			values: {
				status: "failed",
				error_code: "transform_path_missing",
				error_field: "orderId",
				error_path: "order.id",
			},
		},
		...(
			[
				["error_field", "error_path"],
				["error_path", "error_field"],
			] as const
		).flatMap(([column, other]): Case[] => [
			{
				label: `transform_path_missing without ${column}`,
				table: "execution_steps",
				values: {
					status: "failed",
					error_code: "transform_path_missing",
					[other]: "fictitious",
				},
				refused: check(`execution_steps_${column}_check`),
			},
			{
				label: `another error_code with ${column}`,
				table: "execution_steps",
				values: {
					status: "failed",
					error_code: "fault_injected",
					[column]: "fictitious",
				},
				refused: check(`execution_steps_${column}_check`),
			},
			// Sem código: com `=` no lugar de `is not distinct from`, o CHECK daria nulo,
			// e o PostgreSQL aceitaria a linha.
			{
				label: `${column} without an error_code`,
				table: "execution_steps",
				values: { [column]: "fictitious" },
				refused: check(`execution_steps_${column}_check`),
			},
		]),
		// step_attempts.number (J11)
		...[1, 2, 3, 4].map((number): Case => ({
			label: `attempt number ${number}`,
			table: "step_attempts",
			values: { number },
		})),
		...[0, 5].map((number): Case => ({
			label: `attempt number ${number}`,
			table: "step_attempts",
			values: { number },
			refused: check("step_attempts_number_check"),
		})),
		// step_attempts.status
		{
			label: "attempt status succeeded",
			table: "step_attempts",
			values: { status: "succeeded", finished_at: now },
		},
		{
			label: "attempt status canceled",
			table: "step_attempts",
			values: { status: "canceled", finished_at: now },
			refused: check("step_attempts_status_check"),
		},
		// step_attempts.finished_at
		{
			label: "running attempt with finished_at",
			table: "step_attempts",
			values: { status: "running", finished_at: now },
			refused: check("step_attempts_finished_at_check"),
		},
		{
			label: "succeeded attempt without finished_at",
			table: "step_attempts",
			values: { status: "succeeded" },
			refused: check("step_attempts_finished_at_check"),
		},
		// step_attempts.error_code
		{
			label: "failed attempt with an error_code",
			table: "step_attempts",
			values: {
				status: "failed",
				finished_at: now,
				error_code: "step_timeout",
			},
		},
		{
			label: "abandoned attempt with lease_expired",
			table: "step_attempts",
			values: {
				status: "abandoned",
				finished_at: now,
				error_code: "lease_expired",
			},
		},
		{
			label: "failed attempt without error_code",
			table: "step_attempts",
			values: { status: "failed", finished_at: now },
			refused: check("step_attempts_error_code_state_check"),
		},
		{
			label: "succeeded attempt with an error_code",
			table: "step_attempts",
			values: {
				status: "succeeded",
				finished_at: now,
				error_code: "step_timeout",
			},
			refused: check("step_attempts_error_code_state_check"),
		},
		{
			label: "abandoned attempt with a malformed error_code",
			table: "step_attempts",
			values: {
				status: "abandoned",
				finished_at: now,
				error_code: "Lease-Expired",
			},
			refused: check("step_attempts_error_code_check"),
		},
		// jobs: estado, tentativas e lease
		{
			label: "job queued without lease",
			table: "jobs",
			values: { status: "queued" },
		},
		{
			label: "job running with one attempt and a lease",
			table: "jobs",
			values: {
				status: "running",
				attempt_count: 1,
				lease_token: lease,
				locked_until: now,
			},
		},
		{
			label: "job succeeded after four attempts",
			table: "jobs",
			values: { status: "succeeded", attempt_count: 4 },
		},
		{
			label: "job failed without lease",
			table: "jobs",
			values: { status: "failed", attempt_count: 2 },
		},
		{
			label: "job status canceled",
			table: "jobs",
			values: { status: "canceled" },
			refused: check("jobs_status_check"),
		},
		{
			label: "job attempt_count -1",
			table: "jobs",
			values: { attempt_count: -1 },
			refused: check("jobs_attempt_count_check"),
		},
		{
			label: "job attempt_count 5",
			table: "jobs",
			values: { status: "failed", attempt_count: 5 },
			refused: check("jobs_attempt_count_check"),
		},
		{
			label: "job running with attempt_count 0",
			table: "jobs",
			values: {
				status: "running",
				attempt_count: 0,
				lease_token: lease,
				locked_until: now,
			},
			refused: check("jobs_running_attempt_check"),
		},
		{
			label: "job running without lease_token",
			table: "jobs",
			values: { status: "running", attempt_count: 1, locked_until: now },
			refused: check("jobs_lease_token_state_check"),
		},
		{
			label: "job running without locked_until",
			table: "jobs",
			values: { status: "running", attempt_count: 1, lease_token: lease },
			refused: check("jobs_locked_until_state_check"),
		},
		{
			label: "job queued with a lease_token",
			table: "jobs",
			values: { lease_token: lease },
			refused: check("jobs_lease_token_state_check"),
		},
		{
			label: "job succeeded with locked_until",
			table: "jobs",
			values: {
				status: "succeeded",
				attempt_count: 1,
				locked_until: now,
			},
			refused: check("jobs_locked_until_state_check"),
		},
		{
			label: "job without run_at",
			table: "jobs",
			values: { run_at: null },
			refused: { code: NOT_NULL_VIOLATION },
		},
		{
			label: "job for a node without a step",
			table: "jobs",
			values: { node_id: "no_step" },
			refused: {
				code: FOREIGN_KEY_VIOLATION,
				constraint: "jobs_step_fk",
			},
		},
	];

	function baseValues(table: Case["table"]): Values {
		switch (table) {
			case "executions":
				return {
					organization_id: fx.orgA,
					workflow_id: fx.workflowA,
					version_id: fx.versionA,
					status: "queued",
					trigger_kind: "manual",
					input: { json: "{}" },
				};
			case "execution_steps":
				return {
					organization_id: fx.orgA,
					execution_id: fx.executionA,
					node_id: "case_node",
					status: "queued",
				};
			case "step_attempts":
				return {
					organization_id: fx.orgA,
					step_id: fx.stepA,
					number: 1,
					status: "running",
					started_at: now,
				};
			case "jobs":
				return {
					organization_id: fx.orgA,
					execution_id: fx.executionA,
					node_id: "seed_node",
					status: "queued",
					run_at: now,
				};
		}
	}

	// "$executionA" nos casos vira o ID real da execução criada no teste.
	function resolve(values: Values): Values {
		return Object.fromEntries(
			Object.entries(values).map(([column, value]) => [
				column,
				value === "$executionA" ? fx.executionA : value,
			]),
		);
	}

	describe("states and rules", () => {
		it.each(cases)("$label", async (item) => {
			const run = () =>
				insertRow(client, item.table, {
					...baseValues(item.table),
					...resolve(item.values),
				});

			if (item.refused) {
				await expectRefused(client, run, item.refused);
			} else {
				expect(await attempt(client, run)).toBeUndefined();
			}
		});

		it("covers every CHECK created by the schema with a refusing case", async () => {
			const result = await client.query<{ name: string }>(
				`select c.conname as name
				from pg_constraint c
				where c.contype = 'c' and c.connamespace = 'public'::regnamespace
				and c.conrelid in (
					'executions'::regclass,
					'execution_steps'::regclass,
					'step_attempts'::regclass,
					'workflow_versions'::regclass,
					'jobs'::regclass
				)
				order by c.conname`,
			);
			const covered = new Set(
				cases.flatMap((item) =>
					item.refused?.constraint ? [item.refused.constraint] : [],
				),
			);
			// A restrição de `workflow_versions` tem testes próprios acima.
			covered.add("workflow_versions_number_check");

			expect(
				result.rows
					.map((row) => row.name)
					.filter((name) => !covered.has(name)),
			).toEqual([]);
		});

		it("refuses a repeated (execution_id, node_id)", async () => {
			await expectRefused(
				client,
				() =>
					insertRow(client, "execution_steps", {
						organization_id: fx.orgA,
						execution_id: fx.executionA,
						node_id: "seed_node",
						status: "queued",
					}),
				{
					code: UNIQUE_VIOLATION,
					constraint: "execution_steps_execution_node_key",
				},
			);
		});

		it("refuses a repeated (step_id, number)", async () => {
			await insertRow(client, "step_attempts", {
				...baseValues("step_attempts"),
				number: 1,
			});

			await expectRefused(
				client,
				() =>
					insertRow(client, "step_attempts", {
						...baseValues("step_attempts"),
						number: 1,
					}),
				{
					code: UNIQUE_VIOLATION,
					constraint: "step_attempts_step_number_key",
				},
			);
		});

		// ENG-J08. O primeiro job já terminou: o índice parcial de job ativo não se
		// aplica a ele, e a recusa só pode vir da única (execution_id, node_id).
		it("refuses a second job for the same node, even after the first finished", async () => {
			await insertRow(client, "jobs", {
				...baseValues("jobs"),
				status: "succeeded",
				attempt_count: 1,
			});

			await expectRefused(
				client,
				() => insertRow(client, "jobs", baseValues("jobs")),
				{
					code: UNIQUE_VIOLATION,
					constraint: "jobs_execution_node_key",
				},
			);
			const jobs = await client.query(
				"select 1 from jobs where execution_id = $1",
				[fx.executionA],
			);
			expect(jobs.rowCount).toBe(1);
		});

		// ENG-S15: um só job `queued` ou `running` por execução.
		it("refuses a second active job in the execution until the first finishes", async () => {
			await insertRow(client, "execution_steps", {
				organization_id: fx.orgA,
				execution_id: fx.executionA,
				node_id: "next_node",
				status: "queued",
			});
			const first = await insertRow(client, "jobs", baseValues("jobs"));
			const next = { ...baseValues("jobs"), node_id: "next_node" };

			await expectRefused(client, () => insertRow(client, "jobs", next), {
				code: UNIQUE_VIOLATION,
				constraint: "jobs_active_execution_idx",
			});
			// Também com o primeiro em `running`.
			await client.query(
				`update jobs set status = 'running', attempt_count = 1,
				lease_token = $2, locked_until = now() where id = $1`,
				[first, lease],
			);
			await expectRefused(client, () => insertRow(client, "jobs", next), {
				code: UNIQUE_VIOLATION,
				constraint: "jobs_active_execution_idx",
			});

			await client.query(
				`update jobs set status = 'succeeded', lease_token = null,
				locked_until = null where id = $1`,
				[first],
			);
			expect(
				await attempt(client, () => insertRow(client, "jobs", next)),
			).toBeUndefined();
			// Outra execução tem o próprio job ativo, sem conflito.
			expect(
				await attempt(client, () =>
					insertRow(client, "jobs", {
						organization_id: fx.orgB,
						execution_id: fx.executionB,
						node_id: "seed_node",
						status: "queued",
						run_at: now,
					}),
				),
			).toBeUndefined();
		});
	});

	describe("retention", () => {
		async function count(table: string, where: string, id: string) {
			const result = await client.query<{ count: string }>(
				`select count(*) as count from ${table} where ${where} = $1`,
				[id],
			);
			return Number(result.rows[0]?.count);
		}

		it("deleting an execution deletes its steps, attempts and jobs", async () => {
			await insertRow(client, "jobs", {
				...baseValues("jobs"),
				status: "running",
				attempt_count: 2,
				lease_token: lease,
				locked_until: now,
			});
			await insertRow(client, "jobs", {
				organization_id: fx.orgB,
				execution_id: fx.executionB,
				node_id: "seed_node",
				status: "queued",
				run_at: now,
			});
			await insertRow(client, "step_attempts", {
				...baseValues("step_attempts"),
				number: 1,
			});
			await insertRow(client, "step_attempts", {
				...baseValues("step_attempts"),
				number: 2,
				status: "failed",
				finished_at: now,
				error_code: "fault_injected",
			});
			expect(
				await count("execution_steps", "execution_id", fx.executionA),
			).toBe(1);
			expect(await count("step_attempts", "step_id", fx.stepA)).toBe(2);
			expect(await count("jobs", "execution_id", fx.executionA)).toBe(1);

			await client.query("delete from executions where id = $1", [
				fx.executionA,
			]);

			expect(
				await count("execution_steps", "execution_id", fx.executionA),
			).toBe(0);
			expect(await count("step_attempts", "step_id", fx.stepA)).toBe(0);
			expect(await count("jobs", "execution_id", fx.executionA)).toBe(0);
			// A outra organização não é tocada.
			expect(
				await count("execution_steps", "execution_id", fx.executionB),
			).toBe(1);
			expect(await count("jobs", "execution_id", fx.executionB)).toBe(1);
		});

		it("deleting the origin of a reprocessing nulls only reprocessed_from", async () => {
			const reprocessed = await insertRow(client, "executions", {
				...baseValues("executions"),
				trigger_kind: "reprocess",
				reprocessed_from: fx.executionA,
			});

			await client.query("delete from executions where id = $1", [
				fx.executionA,
			]);

			const result = await client.query<{
				reprocessed_from: string | null;
				organization_id: string;
				trigger_kind: string;
			}>(
				`select reprocessed_from, organization_id, trigger_kind
				from executions where id = $1`,
				[reprocessed],
			);
			expect(result.rows).toEqual([
				{
					reprocessed_from: null,
					organization_id: fx.orgA,
					trigger_kind: "reprocess",
				},
			]);
		});
	});
});
