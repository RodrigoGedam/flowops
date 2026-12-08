// Prova a gravação do resultado da etapa no banco real (2.5b): conclusão (ENG-J07,
// S05, S09 e S11), retentativa (S06, J09 e J10), falha definitiva (S08, J11 e T04),
// fencing (J06 e J17) e a invariante S15 depois de cada gravação. Os resultados são
// montados pelo teste, sem o executor da 2.5a. O `run_at` e o lease vencem por UPDATE.
//
// A fila é global: cada teste começa sem execuções, e o banco é só deste arquivo. O
// tudo ou nada, com erros forçados pelo banco, está em record-result-atomicity.
import type { JsonValue } from "@flowops/workflow-engine";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	activeRowsOf,
	attemptsOf,
	backendPid,
	executionStateOf,
	expireLease,
	G2,
	G3,
	inBackground,
	jobsOf,
	LETTERS_TOKEN,
	lockJobRow,
	makeDue,
	postpone,
	queueSnapshot,
	readGraph,
	rollbackAndRelease,
	setLeaseToken,
	stepErrorsOf,
	stepsOf,
	triggerAgain,
	triggeredExecution,
	waiterOf,
} from "../operations/integration-fixtures.js";
import { publishGraph } from "../operations/index.js";
import type { Database } from "../operations/workflow-lock.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import {
	captureJob,
	recordStepResult,
	type CapturedJob,
	type Lease,
	type StepResult,
} from "./index.js";

const TEST_TIMEOUT_MS = 30_000;
const LEASE_LOST = { ok: false, code: "lease_lost" };
// Sorteio que dá o fator 1,0 (0,8 + 0,4 × 0,5): esperas exatas de 2, 4 e 8 s.
const NOMINAL = () => 0.5;

// Outra versão do G1: o gatilho leva a um só nó, que não existe na versão 1.
const VERSION_2 = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "other", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "other" }]
}`;

const succeeded = (output: JsonValue): StepResult => ({
	status: "succeeded",
	output,
});

// Os códigos sem retentativa que não dependem da configuração do nó. O
// `transform_path_missing` tem teste próprio, numa etapa `transform` (FLOW-25B-03).
const NON_RETRYABLE: StepResult[] = [
	{ status: "failed", code: "fault_injection_disabled" },
	{ status: "failed", code: "output_too_large" },
	{ status: "failed", code: "output_unicode_invalid" },
	{ status: "failed", code: "output_too_deep" },
];

describe("recordStepResult", () => {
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

	// Captura o próximo job; o teste sabe qual deve ser.
	async function capture(nodeId: string): Promise<CapturedJob> {
		const captured = await captureJob(database.db);
		if (captured.kind !== "captured")
			throw new Error(`expected a capture, got ${captured.kind}`);
		expect(captured.job.nodeId).toBe(nodeId);
		return captured.job;
	}

	const leaseOf = (job: CapturedJob): Lease => ({
		jobId: job.jobId,
		leaseToken: job.leaseToken,
	});

	// Captura o job de `nodeId` e grava `result` com o lease dele.
	async function run(
		nodeId: string,
		result: StepResult,
		random = NOMINAL,
	): Promise<unknown> {
		const job = await capture(nodeId);
		return recordStepResult(database.db, leaseOf(job), result, { random });
	}

	// ENG-S15: execução ativa → exatamente um job não terminal; terminal → nenhuma
	// etapa nem job não terminal.
	async function expectS15(executionId: string): Promise<void> {
		const { pool } = database;
		const { status } = await executionStateOf(pool, executionId);
		const active = await activeRowsOf(pool, executionId);
		if (status === "succeeded" || status === "failed")
			expect(active).toEqual({ steps: 0, jobs: 0 });
		else expect(active.jobs).toBe(1);
	}

	async function outputsOf(
		executionId: string,
	): Promise<{ node_id: string; output: unknown }[]> {
		const result = await database.pool.query<{
			node_id: string;
			output: unknown;
		}>(
			`select node_id, output from execution_steps
			where execution_id = $1 order by node_id`,
			[executionId],
		);
		return result.rows;
	}

	// A execução terminou no instante em que a tentativa de `nodeId` terminou.
	async function finishedWithAttempt(
		executionId: string,
		nodeId: string,
	): Promise<boolean> {
		const result = await database.pool.query<{ same: boolean }>(
			`select e.finished_at = a.finished_at as same
			from executions e
			join execution_steps s on s.execution_id = e.id and s.node_id = $2
			join step_attempts a on a.step_id = s.id
				and a.number = (select max(number) from step_attempts where step_id = s.id)
			where e.id = $1`,
			[executionId, nodeId],
		);
		return result.rows[0]?.same === true;
	}

	describe("success (ENG-J07)", () => {
		it("runs G1 with a true condition to the end (advanced, advanced, completed)", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);

			expect(await run("t", succeeded({}))).toEqual({
				ok: true,
				outcome: "advanced",
				nextNodeId: "is_priority",
			});
			await expectS15(executionId);
			expect(
				await run("is_priority", succeeded({ result: true })),
			).toEqual({
				ok: true,
				outcome: "advanced",
				nextNodeId: "set_priority",
			});
			await expectS15(executionId);
			expect(
				await run(
					"set_priority",
					succeeded({ orderId: "A-1", priority: "high" }),
				),
			).toEqual({ ok: true, outcome: "completed" });
			await expectS15(executionId);

			expect(await jobsOf(pool, executionId)).toEqual([
				expect.objectContaining({
					node_id: "is_priority",
					status: "succeeded",
					attempt_count: 1,
					lease_token: null,
					locked_until: null,
				}),
				expect.objectContaining({
					node_id: "set_priority",
					status: "succeeded",
					attempt_count: 1,
				}),
				expect.objectContaining({
					node_id: "t",
					status: "succeeded",
					attempt_count: 1,
				}),
			]);
			const attempts = await attemptsOf(pool, executionId);
			expect(
				attempts.map((a) => [a.node_id, a.number, a.status]),
			).toEqual([
				["is_priority", 1, "succeeded"],
				["set_priority", 1, "succeeded"],
				["t", 1, "succeeded"],
			]);
			expect(await outputsOf(executionId)).toEqual([
				{ node_id: "is_priority", output: { result: true } },
				{
					node_id: "set_priority",
					output: { orderId: "A-1", priority: "high" },
				},
				{ node_id: "t", output: {} },
			]);
			expect(
				(await stepsOf(pool, executionId)).map((s) => s.status),
			).toEqual(["succeeded", "succeeded", "succeeded"]);
			expect(await executionStateOf(pool, executionId)).toMatchObject({
				status: "succeeded",
			});
			expect(await finishedWithAttempt(executionId, "set_priority")).toBe(
				true,
			);
		});

		it("completes G1 on a false condition and skips set_priority (ENG-C17 and S09)", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);

			await run("t", succeeded({}));
			await expectS15(executionId);
			expect(
				await run("is_priority", succeeded({ result: false })),
			).toEqual({ ok: true, outcome: "completed" });
			await expectS15(executionId);

			expect(await stepsOf(pool, executionId)).toEqual([
				{
					node_id: "is_priority",
					status: "succeeded",
					skip_reason: null,
					error_code: null,
				},
				{
					node_id: "set_priority",
					status: "skipped",
					skip_reason: "branch_not_taken",
					error_code: null,
				},
				{
					node_id: "t",
					status: "succeeded",
					skip_reason: null,
					error_code: null,
				},
			]);
			// Sem job nem tentativa para a etapa pulada.
			expect(
				(await jobsOf(pool, executionId)).map((j) => j.node_id),
			).toEqual(["is_priority", "t"]);
			expect(
				(await attemptsOf(pool, executionId)).map((a) => a.node_id),
			).toEqual(["is_priority", "t"]);
			const execution = await executionStateOf(pool, executionId);
			expect(execution.status).toBe("succeeded");
			expect(execution.finished_at).not.toBeNull();
			expect(await finishedWithAttempt(executionId, "is_priority")).toBe(
				true,
			);
		});

		it("skips high and summary on G3 with false and continues with normal", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool, G3);

			await run("t", succeeded({}));
			await expectS15(executionId);
			expect(await run("c", succeeded({ result: false }))).toEqual({
				ok: true,
				outcome: "advanced",
				nextNodeId: "normal",
			});
			await expectS15(executionId);
			expect(await stepsOf(pool, executionId)).toEqual([
				expect.objectContaining({ node_id: "c", status: "succeeded" }),
				{
					node_id: "high",
					status: "skipped",
					skip_reason: "branch_not_taken",
					error_code: null,
				},
				{
					node_id: "normal",
					status: "queued",
					skip_reason: null,
					error_code: null,
				},
				{
					node_id: "summary",
					status: "skipped",
					skip_reason: "branch_not_taken",
					error_code: null,
				},
				expect.objectContaining({ node_id: "t", status: "succeeded" }),
			]);

			expect(
				await run("normal", succeeded({ priority: "normal" })),
			).toEqual({ ok: true, outcome: "completed" });
			await expectS15(executionId);
			expect(await executionStateOf(pool, executionId)).toMatchObject({
				status: "succeeded",
			});
		});

		it("enqueues the successor with attempt_count 0, no lease, and run_at and created_at equal to the attempt end", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);

			await run("t", succeeded({}));

			const successor = await pool.query<{
				status: string;
				attempt_count: number;
				lease_token: string | null;
				locked_until: string | null;
				run_at_is_end: boolean;
				created_at_is_end: boolean;
			}>(
				`select j.status, j.attempt_count, j.lease_token, j.locked_until::text,
					j.run_at = a.finished_at as run_at_is_end,
					j.created_at = a.finished_at as created_at_is_end
				from jobs j
				join execution_steps s on s.execution_id = j.execution_id and s.node_id = 't'
				join step_attempts a on a.step_id = s.id and a.number = 1
				where j.execution_id = $1 and j.node_id = 'is_priority'`,
				[executionId],
			);
			expect(successor.rows).toEqual([
				{
					status: "queued",
					attempt_count: 0,
					lease_token: null,
					locked_until: null,
					run_at_is_end: true,
					created_at_is_end: true,
				},
			]);
			// A captura seguinte pega o sucessor.
			const next = await capture("is_priority");
			expect(next.attempt).toBe(1);
		});
	});

	describe("retry (ENG-S06, J09 and J10)", () => {
		// O `run_at` do job, comparado no SQL com o fim da tentativa mais a espera.
		async function waitAfterAttempt(
			jobId: string,
			number: number,
			wait: string,
			runAt: string,
		): Promise<{ exact: boolean; returned: boolean }> {
			const result = await database.pool.query<{
				exact: boolean;
				returned: boolean;
			}>(
				`select j.run_at = a.finished_at + $3::interval as exact,
					j.run_at = $4::timestamptz as returned
				from jobs j
				join execution_steps s on s.organization_id = j.organization_id
					and s.execution_id = j.execution_id and s.node_id = j.node_id
				join step_attempts a on a.step_id = s.id and a.number = $2
				where j.id = $1`,
				[jobId, number, wait, runAt],
			);
			const row = result.rows[0];
			if (!row) throw new Error("no job");
			return row;
		}

		it(
			"schedules retries 2, 4 and 8 s after each attempt, and the 4th failure is terminal",
			async () => {
				const { pool, db } = database;
				const { executionId } = await triggeredExecution(db, pool, G2);
				await run("t", succeeded({}));
				const codes = [
					"fault_injected",
					"step_timeout",
					"step_internal_error",
				] as const;
				const waits = ["2 seconds", "4 seconds", "8 seconds"];
				let flakyJobId: string | undefined;

				for (const [index, code] of codes.entries()) {
					const number = index + 1;
					const job = await capture("flaky");
					flakyJobId ??= job.jobId;
					// O mesmo job em todas as tentativas (ENG-J01).
					expect(job.jobId).toBe(flakyJobId);
					expect(job.attempt).toBe(number);

					const recorded = await recordStepResult(
						db,
						leaseOf(job),
						{ status: "failed", code },
						{ random: NOMINAL },
					);

					expect(recorded).toEqual({
						ok: true,
						outcome: "retry_scheduled",
						runAt: expect.any(String) as unknown,
					});
					if (!recorded.ok || recorded.outcome !== "retry_scheduled")
						throw new Error("not scheduled");
					expect(
						await waitAfterAttempt(
							job.jobId,
							number,
							waits[index] ?? "",
							recorded.runAt,
						),
					).toEqual({ exact: true, returned: true });
					expect(
						(await attemptsOf(pool, executionId)).filter(
							(a) => a.node_id === "flaky",
						),
					).toEqual(
						codes.slice(0, number).map(
							(failed, i) =>
								expect.objectContaining({
									number: i + 1,
									status: "failed",
									error_code: failed,
								}) as unknown,
						),
					);
					expect(await jobsOf(pool, executionId)).toContainEqual(
						expect.objectContaining({
							id: job.jobId,
							status: "queued",
							attempt_count: number,
							lease_token: null,
							locked_until: null,
						}),
					);
					expect(await stepsOf(pool, executionId)).toContainEqual({
						node_id: "flaky",
						status: "queued",
						skip_reason: null,
						error_code: null,
					});
					expect(await outputsOf(executionId)).toContainEqual({
						node_id: "flaky",
						output: null,
					});
					expect(
						await executionStateOf(pool, executionId),
					).toMatchObject({ status: "running" });
					await expectS15(executionId);
					// Antes do `run_at`, nada a capturar. O `run_at` exato já foi conferido
					// acima; o job vai para 1 hora à frente, para a recusa não depender da
					// velocidade da máquina (FLOW-25B-01).
					await postpone(pool, job.jobId);
					expect(await captureJob(db)).toEqual({ kind: "empty" });
					await makeDue(pool, job.jobId);
				}

				// 4ª tentativa: o erro admite retentativa, mas não há 5ª (ENG-J11).
				const fourth = await capture("flaky");
				expect(fourth.attempt).toBe(4);
				expect(
					await recordStepResult(
						db,
						leaseOf(fourth),
						{ status: "failed", code: "fault_injected" },
						{ random: NOMINAL },
					),
				).toEqual({ ok: true, outcome: "failed" });
				await expectS15(executionId);

				const attempts = (await attemptsOf(pool, executionId)).filter(
					(a) => a.node_id === "flaky",
				);
				expect(attempts.map((a) => [a.number, a.status])).toEqual([
					[1, "failed"],
					[2, "failed"],
					[3, "failed"],
					[4, "failed"],
				]);
				expect(attempts[3]?.error_code).toBe("fault_injected");
				expect(await jobsOf(pool, executionId)).toContainEqual(
					expect.objectContaining({
						node_id: "flaky",
						status: "failed",
						attempt_count: 4,
					}),
				);
				expect(await stepsOf(pool, executionId)).toEqual([
					{
						node_id: "after",
						status: "skipped",
						skip_reason: "upstream_failed",
						error_code: null,
					},
					{
						node_id: "flaky",
						status: "failed",
						skip_reason: null,
						error_code: "fault_injected",
					},
					expect.objectContaining({
						node_id: "t",
						status: "succeeded",
					}),
				]);
				expect(await executionStateOf(pool, executionId)).toMatchObject(
					{ status: "failed" },
				);
				expect(await captureJob(db)).toEqual({ kind: "empty" });
			},
			TEST_TIMEOUT_MS,
		);

		it("waits 1.6 s after the first attempt when the draw is 0", async () => {
			const { pool, db } = database;
			await triggeredExecution(db, pool, G2);
			await run("t", succeeded({}));
			const job = await capture("flaky");

			const recorded = await recordStepResult(
				db,
				leaseOf(job),
				{ status: "failed", code: "fault_injected" },
				{ random: () => 0 },
			);

			if (!recorded.ok || recorded.outcome !== "retry_scheduled")
				throw new Error("not scheduled");
			expect(
				await waitAfterAttempt(
					job.jobId,
					1,
					"1.6 seconds",
					recorded.runAt,
				),
			).toEqual({ exact: true, returned: true });
		});

		it("finishes G2 after two failures with a success on the 3rd attempt", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool, G2);
			await run("t", succeeded({}));
			for (let attempt = 1; attempt <= 2; attempt += 1) {
				const job = await capture("flaky");
				await recordStepResult(
					db,
					leaseOf(job),
					{ status: "failed", code: "fault_injected" },
					{ random: NOMINAL },
				);
				await expectS15(executionId);
				await makeDue(pool, job.jobId);
			}
			expect(await run("flaky", succeeded({}))).toEqual({
				ok: true,
				outcome: "advanced",
				nextNodeId: "after",
			});
			await expectS15(executionId);
			expect(await run("after", succeeded({ status: "ok" }))).toEqual({
				ok: true,
				outcome: "completed",
			});
			await expectS15(executionId);

			const jobs = await jobsOf(pool, executionId);
			expect(
				jobs.map((j) => [j.node_id, j.status, j.attempt_count]),
			).toEqual([
				["after", "succeeded", 1],
				["flaky", "succeeded", 3],
				["t", "succeeded", 1],
			]);
			expect(await executionStateOf(pool, executionId)).toMatchObject({
				status: "succeeded",
			});
		});
	});

	describe("terminal failure (ENG-S08, J09 and T04)", () => {
		it.each(NON_RETRYABLE)(
			"fails on the first attempt with $code, with a null output",
			async (result) => {
				const { pool, db } = database;
				const { executionId } = await triggeredExecution(db, pool);

				expect(await run("t", result)).toEqual({
					ok: true,
					outcome: "failed",
				});
				await expectS15(executionId);

				const code = (result as { code: string }).code;
				expect(await attemptsOf(pool, executionId)).toEqual([
					expect.objectContaining({
						node_id: "t",
						number: 1,
						status: "failed",
						error_code: code,
					}),
				]);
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
					expect.objectContaining({
						node_id: "t",
						status: "failed",
						error_code: code,
					}),
				]);
				expect(await outputsOf(executionId)).toContainEqual({
					node_id: "t",
					output: null,
				});
				// Campo e caminho ficam nulos fora do `transform_path_missing`.
				expect(await stepErrorsOf(pool, executionId)).toContainEqual({
					node_id: "t",
					error_code: code,
					error_field: null,
					error_path: null,
				});
				expect(await executionStateOf(pool, executionId)).toMatchObject(
					{ status: "failed" },
				);
				expect(await finishedWithAttempt(executionId, "t")).toBe(true);
			},
		);

		// O `summary` do G3 é uma etapa `transform` da versão fixada; `ref` ←
		// `$steps.high.orderId` está na configuração dele. O par é diferente do usado no
		// teste do failStepTerminally (FLOW-25B-03).
		it("fails on the first attempt with transform_path_missing and stores the field and path", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool, G3);
			await run("t", succeeded({}));
			await run("c", succeeded({ result: true }));
			await run("high", succeeded({ orderId: "A-1" }));

			expect(
				await run("summary", {
					status: "failed",
					code: "transform_path_missing",
					field: "ref",
					path: "$steps.high.orderId",
				}),
			).toEqual({ ok: true, outcome: "failed" });
			await expectS15(executionId);

			expect(
				(await attemptsOf(pool, executionId)).filter(
					(a) => a.node_id === "summary",
				),
			).toEqual([
				expect.objectContaining({
					number: 1,
					status: "failed",
					error_code: "transform_path_missing",
				}),
			]);
			expect(await outputsOf(executionId)).toContainEqual({
				node_id: "summary",
				output: null,
			});
			const none = {
				error_code: null,
				error_field: null,
				error_path: null,
			};
			expect(await stepErrorsOf(pool, executionId)).toEqual([
				{ node_id: "c", ...none },
				{ node_id: "high", ...none },
				{ node_id: "normal", ...none },
				{
					node_id: "summary",
					error_code: "transform_path_missing",
					error_field: "ref",
					error_path: "$steps.high.orderId",
				},
				{ node_id: "t", ...none },
			]);
			expect(await executionStateOf(pool, executionId)).toMatchObject({
				status: "failed",
			});
			expect(await finishedWithAttempt(executionId, "summary")).toBe(
				true,
			);
		});

		it("keeps an abandoned 1st attempt when the 2nd fails without retry", async () => {
			const { pool, db } = database;
			const { executionId, jobId } = await triggeredExecution(db, pool);
			await capture("t");
			await expireLease(pool, jobId);
			const second = await capture("t");
			expect(second.attempt).toBe(2);
			const first = (await attemptsOf(pool, executionId))[0];
			expect(first).toMatchObject({ number: 1, status: "abandoned" });

			expect(
				await recordStepResult(db, leaseOf(second), {
					status: "failed",
					code: "output_too_large",
				}),
			).toEqual({ ok: true, outcome: "failed" });

			expect(await attemptsOf(pool, executionId)).toEqual([
				first,
				expect.objectContaining({
					number: 2,
					status: "failed",
					error_code: "output_too_large",
				}),
			]);
			await expectS15(executionId);
		});
	});

	describe("fencing (ENG-J06 and J17)", () => {
		const kinds: { label: string; result: StepResult }[] = [
			{ label: "success", result: succeeded({}) },
			{
				label: "retry",
				result: { status: "failed", code: "fault_injected" },
			},
			{
				label: "terminal failure",
				result: { status: "failed", code: "output_too_large" },
			},
		];

		describe.each(kinds)("$label", ({ result }) => {
			it("answers lease_lost and writes nothing when the lease expired", async () => {
				const { pool, db } = database;
				const { executionId, jobId } = await triggeredExecution(
					db,
					pool,
				);
				const job = await capture("t");
				await expireLease(pool, jobId);
				const before = await queueSnapshot(pool, executionId);

				expect(
					await recordStepResult(db, leaseOf(job), result, {
						random: NOMINAL,
					}),
				).toEqual(LEASE_LOST);
				expect(await queueSnapshot(pool, executionId)).toEqual(before);
			});

			it("answers lease_lost and writes nothing when another worker recaptured the job", async () => {
				const { pool, db } = database;
				const { executionId, jobId } = await triggeredExecution(
					db,
					pool,
				);
				const job = await capture("t");
				await expireLease(pool, jobId);
				const other = await capture("t");
				expect(other.leaseToken).not.toBe(job.leaseToken);
				const before = await queueSnapshot(pool, executionId);

				expect(
					await recordStepResult(db, leaseOf(job), result, {
						random: NOMINAL,
					}),
				).toEqual(LEASE_LOST);
				expect(await queueSnapshot(pool, executionId)).toEqual(before);
			});
		});

		it("answers lease_lost and writes nothing when the same call repeats after a success", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);
			const job = await capture("t");
			const result = succeeded({});
			expect(
				await recordStepResult(db, leaseOf(job), result),
			).toMatchObject({ ok: true, outcome: "advanced" });
			const before = await queueSnapshot(pool, executionId);

			expect(await recordStepResult(db, leaseOf(job), result)).toEqual(
				LEASE_LOST,
			);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});

		it.each([
			{ label: "U+0000", malformed: "fictitious\u0000token" },
			{ label: "any text", malformed: "fictitious-malformed-token" },
		])(
			"a malformed token ($label) answers lease_lost and writes nothing",
			async ({ malformed }) => {
				const { pool, db } = database;
				const { executionId } = await triggeredExecution(db, pool);
				const job = await capture("t");
				const before = await queueSnapshot(pool, executionId);

				expect(
					await recordStepResult(
						db,
						{ jobId: job.jobId, leaseToken: malformed },
						succeeded({}),
					),
				).toEqual(LEASE_LOST);
				expect(await queueSnapshot(pool, executionId)).toEqual(before);
			},
		);

		// Token fixo com letras gravado no job: a versão em maiúsculas é recusada, e a
		// em minúsculas, aceita (FLOW-25B-04).
		it("the token in upper case answers lease_lost and writes nothing, and the lower case one records", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);
			const job = await capture("t");
			await setLeaseToken(pool, job.jobId, LETTERS_TOKEN);
			const before = await queueSnapshot(pool, executionId);

			expect(
				await recordStepResult(
					db,
					{
						jobId: job.jobId,
						leaseToken: LETTERS_TOKEN.toUpperCase(),
					},
					succeeded({}),
				),
			).toEqual(LEASE_LOST);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);

			expect(
				await recordStepResult(
					db,
					{ jobId: job.jobId, leaseToken: LETTERS_TOKEN },
					succeeded({}),
				),
			).toEqual({
				ok: true,
				outcome: "advanced",
				nextNodeId: "is_priority",
			});
		});
	});

	describe("impossible inputs", () => {
		// Um `db` que reprova qualquer uso: prova que a recusa veio antes do banco.
		function untouchableDb(touched: string[]): Database {
			return new Proxy({} as Database, {
				get(_, property) {
					touched.push(String(property));
					throw new Error("the database was used");
				},
			});
		}

		it.each([
			{
				label: "canceled",
				result: { status: "canceled" },
				message: "resultado com estado que não se grava.",
			},
			{
				label: "an undefined output",
				result: { status: "succeeded", output: undefined },
				message: "resultado sem saída para gravar.",
			},
			{
				label: "a missing output",
				result: { status: "succeeded" },
				message: "resultado sem saída para gravar.",
			},
		])(
			"rejects $label without using the database",
			async ({ result, message }) => {
				const touched: string[] = [];

				await expect(
					recordStepResult(
						untouchableDb(touched),
						{
							jobId: "00000000-0000-7000-8000-000000000001",
							leaseToken: "00000000-0000-4000-8000-000000000002",
						},
						result as unknown as StepResult,
					),
				).rejects.toThrow(message);
				expect(touched).toEqual([]);
			},
		);

		it.each([
			{ label: "a string result", output: { result: "yes" } },
			{ label: "no result", output: {} },
		])(
			"rejects a condition with $label and writes nothing",
			async ({ output }) => {
				const { pool, db } = database;
				const { executionId } = await triggeredExecution(db, pool);
				await run("t", succeeded({}));
				const job = await capture("is_priority");
				const before = await queueSnapshot(pool, executionId);

				await expect(
					recordStepResult(db, leaseOf(job), succeeded(output)),
				).rejects.toThrow("Expected a boolean result from a condition");
				expect(await queueSnapshot(pool, executionId)).toEqual(before);
			},
		);

		it("rejects a draw equal to 1 and writes nothing", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);
			const job = await capture("t");
			const before = await queueSnapshot(pool, executionId);

			await expect(
				recordStepResult(
					db,
					leaseOf(job),
					{ status: "failed", code: "fault_injected" },
					{ random: () => 1 },
				),
			).rejects.toThrow(RangeError);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});
	});

	describe("copy on entry", () => {
		it(
			"records the original result and branch when the caller changes it during the lock wait",
			async () => {
				const { pool, db } = database;
				const { executionId } = await triggeredExecution(db, pool);
				await run("t", succeeded({}));
				const job = await capture("is_priority");
				const output = { result: true };
				const result: StepResult = { status: "succeeded", output };
				const blocker = await lockJobRow(pool, job.jobId);
				let pending: Promise<unknown> | undefined;
				try {
					const blockerPid = await backendPid(blocker);
					pending = inBackground(
						recordStepResult(db, leaseOf(job), result),
					);
					// A operação espera a trava do job; só então o resultado muda.
					await waiterOf(pool, blockerPid);
					output.result = false;
					await blocker.query("commit");

					expect(await pending).toEqual({
						ok: true,
						outcome: "advanced",
						nextNodeId: "set_priority",
					});
				} finally {
					try {
						await rollbackAndRelease(blocker);
					} finally {
						await pending?.catch(() => undefined);
					}
				}
				expect(await outputsOf(executionId)).toContainEqual({
					node_id: "is_priority",
					output: { result: true },
				});
				expect(await stepsOf(pool, executionId)).toContainEqual(
					expect.objectContaining({
						node_id: "set_priority",
						status: "queued",
					}),
				);
			},
			TEST_TIMEOUT_MS,
		);
	});

	describe("data", () => {
		it("stores an output with __proto__, null, accents and quotes as it was", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);
			// JSON.parse cria `__proto__` como chave própria, como o leitor do motor.
			const text =
				'{"__proto__": {"polluted": true}, "empty": null, "name": "Ação \\"citada\\" — ü"}';
			const output = JSON.parse(text) as JsonValue;

			await run("t", succeeded(output));

			const stored = await pool.query<{ same: boolean; kind: string }>(
				`select output = $2::jsonb as same,
					jsonb_typeof(output -> '__proto__') as kind
				from execution_steps where execution_id = $1 and node_id = 't'`,
				[executionId, text],
			);
			expect(stored.rows).toEqual([{ same: true, kind: "object" }]);
		});

		it("stores the JSON null as an output, not as SQL NULL", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);

			await run("t", succeeded(null));

			const stored = await pool.query<{ json_null: boolean }>(
				`select output = 'null'::jsonb as json_null
				from execution_steps where execution_id = $1 and node_id = 't'`,
				[executionId],
			);
			expect(stored.rows).toEqual([{ json_null: true }]);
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
			const job = await capture("t");
			expect(job.executionId).toBe(first.executionId);
			const before = await queueSnapshot(pool, second.executionId);

			await recordStepResult(db, leaseOf(job), succeeded({}));

			expect(await queueSnapshot(pool, second.executionId)).toEqual(
				before,
			);
		});

		it("follows the version pinned by the execution, even with a newer one published", async () => {
			const { pool, db } = database;
			const { organizationId, workflowId, executionId } =
				await triggeredExecution(db, pool);
			const published = await publishGraph(db, {
				organizationId,
				workflowId,
				graph: readGraph(VERSION_2),
				faultInjectionEnabled: true,
			});
			expect(published).toMatchObject({ ok: true, number: 2 });

			expect(await run("t", succeeded({}))).toEqual({
				ok: true,
				outcome: "advanced",
				nextNodeId: "is_priority",
			});
			expect(
				(await jobsOf(pool, executionId)).map((j) => j.node_id),
			).toEqual(["is_priority", "t"]);
		});
	});
});
