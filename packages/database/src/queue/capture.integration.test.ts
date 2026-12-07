// Prova a captura no banco real: o que ela grava (ENG-J04, S03, S04 e S07), a ordem
// da fila (J03), a disputa entre consumidores (SKIP LOCKED), a recaptura (J13), as
// tentativas esgotadas (J14) e o fencing com uma recaptura de verdade (X09). O lease
// vence por um UPDATE direto em `locked_until`, sem esperar 30 s.
//
// A fila é global: cada teste começa sem execuções, e o banco é só deste arquivo.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	activeRowsOf,
	advanceExecution,
	attemptsOf,
	backendPid,
	executionStateOf,
	expireLease,
	inBackground,
	jobsOf,
	leaseBySql,
	lockJobRow,
	lockTable,
	queueSnapshot,
	rollbackAndRelease,
	stepsOf,
	triggeredExecution,
	waiterOf,
	withinDeadline,
} from "../operations/integration-fixtures.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { captureJob, renewLease, type CapturedJob } from "./index.js";
import { withLease } from "./lease.js";

const TEST_TIMEOUT_MS = 30_000;
const NO_WAIT_MS = 5_000;

describe("job capture", () => {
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

	async function captured(): Promise<CapturedJob> {
		const result = await captureJob(database.db);
		if (result.kind !== "captured")
			throw new Error(`expected a capture, got ${result.kind}`);
		return result.job;
	}

	describe("what a capture writes", () => {
		it("captures the job of t in triggered G1 and starts attempt 1", async () => {
			const { pool, db } = database;
			const { organizationId, executionId, jobId } =
				await triggeredExecution(db, pool);

			const job = await captured();

			const step = await pool.query<{ id: string }>(
				"select id from execution_steps where execution_id = $1 and node_id = 't'",
				[executionId],
			);
			expect(job).toEqual({
				organizationId,
				jobId,
				executionId,
				stepId: step.rows[0]?.id,
				nodeId: "t",
				attempt: 1,
				leaseToken: expect.any(String) as unknown,
				lockedUntil: expect.any(String) as unknown,
			});
			expect(await executionStateOf(pool, executionId)).toEqual({
				status: "running",
				finished_at: null,
			});
			expect(await stepsOf(pool, executionId)).toEqual([
				expect.objectContaining({
					node_id: "is_priority",
					status: "queued",
				}),
				expect.objectContaining({
					node_id: "set_priority",
					status: "queued",
				}),
				expect.objectContaining({ node_id: "t", status: "running" }),
			]);
			expect(await attemptsOf(pool, executionId)).toEqual([
				expect.objectContaining({
					node_id: "t",
					number: 1,
					status: "running",
					error_code: null,
					finished_at: null,
				}),
			]);
			// Prazo, token e início comparados no SQL, sem passar por um Date.
			const lease = await pool.query<{
				attempt_count: number;
				status: string;
				same_token: boolean;
				same_deadline: boolean;
				thirty_seconds: boolean;
				created_at_is_ts: boolean;
			}>(
				`select j.attempt_count, j.status,
					j.lease_token = $2::uuid as same_token,
					j.locked_until = $3::timestamptz as same_deadline,
					j.locked_until = a.started_at + interval '30 seconds' as thirty_seconds,
					a.created_at = a.started_at as created_at_is_ts
				from jobs j
				join execution_steps s on s.execution_id = j.execution_id and s.node_id = j.node_id
				join step_attempts a on a.step_id = s.id
				where j.id = $1`,
				[jobId, job.leaseToken, job.lockedUntil],
			);
			expect(lease.rows).toEqual([
				{
					attempt_count: 1,
					status: "running",
					same_token: true,
					same_deadline: true,
					thirty_seconds: true,
					created_at_is_ts: true,
				},
			]);
		});

		it("answers empty for an empty queue and for a job whose run_at is in the future, writing nothing", async () => {
			const { pool, db } = database;
			expect(await captureJob(db)).toEqual({ kind: "empty" });

			const { executionId, jobId } = await triggeredExecution(db, pool);
			await pool.query(
				"update jobs set run_at = clock_timestamp() + interval '1 hour' where id = $1",
				[jobId],
			);
			const before = await queueSnapshot(pool, executionId);

			expect(await captureJob(db)).toEqual({ kind: "empty" });
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});

		it("takes the smallest run_at first, even when that job was inserted later", async () => {
			const { pool, db } = database;
			const first = await triggeredExecution(db, pool);
			const second = await triggeredExecution(db, pool);
			await pool.query(
				`update jobs set run_at = (select run_at from jobs where id = $2) - interval '1 minute'
				where id = $1`,
				[second.jobId, first.jobId],
			);

			expect((await captured()).jobId).toBe(second.jobId);
			expect((await captured()).jobId).toBe(first.jobId);
		});

		it("captures a queued job of another step while the execution is already running", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);
			const jobId = await advanceExecution(
				pool,
				executionId,
				"is_priority",
				{
					succeeded: [{ nodeId: "t", output: "{}" }],
				},
			);

			const job = await captured();

			expect(job).toMatchObject({
				jobId,
				nodeId: "is_priority",
				attempt: 1,
			});
			expect(await executionStateOf(pool, executionId)).toEqual({
				status: "running",
				finished_at: null,
			});
			expect(await stepsOf(pool, executionId)).toContainEqual(
				expect.objectContaining({
					node_id: "is_priority",
					status: "running",
				}),
			);
		});

		it("captures a retry as attempt 2 and leaves the failed attempt 1 unchanged", async () => {
			const { pool, db } = database;
			const { executionId, jobId } = await triggeredExecution(db, pool);
			await leaseBySql(pool, jobId);
			// O estado de uma retentativa da 2.5b: tentativa 1 `failed`, job e etapa de
			// volta a `queued`, com o contador em 1 e o `run_at` já vencido.
			await pool.query(
				`update step_attempts set status = 'failed', error_code = 'fault_injected',
					finished_at = clock_timestamp()
				where step_id = (select id from execution_steps
					where execution_id = $1 and node_id = 't')`,
				[executionId],
			);
			await pool.query(
				`update jobs set status = 'queued', lease_token = null, locked_until = null,
					run_at = clock_timestamp() - interval '1 second'
				where id = $1`,
				[jobId],
			);
			await pool.query(
				"update execution_steps set status = 'queued' where execution_id = $1 and node_id = 't'",
				[executionId],
			);
			const [attemptOne] = await attemptsOf(pool, executionId);

			const job = await captured();

			expect(job).toMatchObject({ jobId, attempt: 2 });
			expect(await attemptsOf(pool, executionId)).toEqual([
				attemptOne,
				expect.objectContaining({
					number: 2,
					status: "running",
					finished_at: null,
				}),
			]);
			expect(await stepsOf(pool, executionId)).toContainEqual(
				expect.objectContaining({ node_id: "t", status: "running" }),
			);
		});
	});

	describe("concurrent consumers", () => {
		it(
			"two consumers and one job: the second answers empty without waiting, and there is one attempt",
			async () => {
				const { pool, db } = database;
				const { executionId } = await triggeredExecution(db, pool);
				// SHARE em `step_attempts` para a primeira captura no INSERT da tentativa,
				// depois de travar e atualizar o job.
				const blocker = await lockTable(pool, "step_attempts");
				let first: Promise<unknown> | undefined;
				let second: Promise<unknown> | undefined;
				try {
					const blockerPid = await backendPid(blocker);
					first = inBackground(captureJob(db));
					await waiterOf(pool, blockerPid);

					second = captureJob(db);
					expect(
						await withinDeadline(
							second,
							NO_WAIT_MS,
							"the second capture",
						),
					).toEqual({ kind: "empty" });

					await blocker.query("commit");
					expect(await first).toMatchObject({ kind: "captured" });
					expect(await attemptsOf(pool, executionId)).toHaveLength(1);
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

		it(
			"two jobs with the first locked by the test: the capture takes the second without waiting",
			async () => {
				const { pool, db } = database;
				const first = await triggeredExecution(db, pool);
				const second = await triggeredExecution(db, pool);
				const blocker = await lockJobRow(pool, first.jobId);
				let capture: Promise<unknown> | undefined;
				try {
					capture = captureJob(db);
					const result = await withinDeadline(
						capture,
						NO_WAIT_MS,
						"the capture",
					);
					expect(result).toMatchObject({
						kind: "captured",
						job: { jobId: second.jobId },
					});
				} finally {
					// Se o prazo venceu, a captura ainda espera a trava: ela termina antes
					// do próximo teste, que começa apagando as execuções.
					try {
						await rollbackAndRelease(blocker);
					} finally {
						await capture?.catch(() => undefined);
					}
				}
			},
			TEST_TIMEOUT_MS,
		);
	});

	describe("recapture (ENG-J13)", () => {
		it("abandons attempt 1 and starts attempt 2 at the same instant, with a new token", async () => {
			const { pool, db } = database;
			const { executionId, jobId } = await triggeredExecution(db, pool);
			const firstLease = await captured();
			await expireLease(pool, jobId);

			const secondLease = await captured();

			expect(secondLease).toMatchObject({ jobId, attempt: 2 });
			expect(secondLease.leaseToken).not.toBe(firstLease.leaseToken);
			const attempts = await attemptsOf(pool, executionId);
			expect(attempts).toEqual([
				expect.objectContaining({
					number: 1,
					status: "abandoned",
					error_code: "lease_expired",
				}),
				expect.objectContaining({
					number: 2,
					status: "running",
					finished_at: null,
				}),
			]);
			expect(attempts[0]?.finished_at).toBe(attempts[1]?.started_at);
			// A tentativa nova é criada no mesmo instante em que começa.
			const created = await pool.query<{ created_at_is_ts: boolean }>(
				`select a.created_at = a.started_at as created_at_is_ts
				from step_attempts a join execution_steps s on s.id = a.step_id
				where s.execution_id = $1 and a.number = 2`,
				[executionId],
			);
			expect(created.rows).toEqual([{ created_at_is_ts: true }]);
			expect(await jobsOf(pool, executionId)).toEqual([
				expect.objectContaining({
					status: "running",
					attempt_count: 2,
					lease_token: secondLease.leaseToken,
				}),
			]);
			expect(await stepsOf(pool, executionId)).toContainEqual(
				expect.objectContaining({ node_id: "t", status: "running" }),
			);
			expect(await executionStateOf(pool, executionId)).toEqual({
				status: "running",
				finished_at: null,
			});
		});

		it("answers empty while the lease is valid", async () => {
			const { pool, db } = database;
			const { executionId } = await triggeredExecution(db, pool);
			await captured();
			const before = await queueSnapshot(pool, executionId);

			expect(await captureJob(db)).toEqual({ kind: "empty" });
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});

		it("fences the stale worker after a real recapture (ENG-X09)", async () => {
			const { pool, db } = database;
			const { executionId, jobId } = await triggeredExecution(db, pool);
			const leaseA = await captured();
			await expireLease(pool, jobId);
			await captured();
			const before = await queueSnapshot(pool, executionId);
			let called = false;

			expect(await renewLease(db, leaseA)).toEqual({
				ok: false,
				code: "lease_lost",
			});
			expect(
				await withLease(db, leaseA, () => {
					called = true;
					return Promise.resolve();
				}),
			).toEqual({ ok: false, code: "lease_lost" });
			expect(called).toBe(false);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});
	});

	describe("exhausted attempts (ENG-J14)", () => {
		it("fails the execution when the 4th lease expires, and the next capture takes the next job", async () => {
			const { pool, db } = database;
			const { organizationId, executionId, jobId } =
				await triggeredExecution(db, pool);
			for (let attempt = 1; attempt <= 4; attempt += 1) {
				expect(await captured()).toMatchObject({ jobId, attempt });
				await expireLease(pool, jobId);
			}
			const next = await triggeredExecution(db, pool);

			expect(await captureJob(db)).toEqual({
				kind: "exhausted",
				organizationId,
				jobId,
				executionId,
				nodeId: "t",
			});

			const attempts = await attemptsOf(pool, executionId);
			expect(
				attempts.map((a) => [a.number, a.status, a.error_code]),
			).toEqual([
				[1, "abandoned", "lease_expired"],
				[2, "abandoned", "lease_expired"],
				[3, "abandoned", "lease_expired"],
				[4, "abandoned", "lease_expired"],
			]);
			expect(await jobsOf(pool, executionId)).toEqual([
				expect.objectContaining({
					status: "failed",
					attempt_count: 4,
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
					error_code: "step_attempts_exhausted",
				},
			]);
			expect(await executionStateOf(pool, executionId)).toEqual({
				status: "failed",
				finished_at: attempts[3]?.finished_at,
			});
			expect(await activeRowsOf(pool, executionId)).toEqual({
				steps: 0,
				jobs: 0,
			});

			expect(await captured()).toMatchObject({
				jobId: next.jobId,
				attempt: 1,
			});
		});
	});
});
