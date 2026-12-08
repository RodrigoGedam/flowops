// Tudo ou nada da gravação do resultado (ENG-J07, S06 e S11): um erro do banco no
// último passo desfaz também a tentativa, o job e a etapa. O erro vem de triggers
// criados só aqui; por isso este arquivo tem um banco próprio, e os triggers não
// aparecem no teste de catálogo dos outros. Cada teste remove o seu num `finally`.
//
// A fila é global: cada teste começa sem execuções.
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	attemptsOf,
	expireLease,
	queueSnapshot,
	triggeredExecution,
} from "../operations/integration-fixtures.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import {
	captureJob,
	recordStepResult,
	type CapturedJob,
	type Lease,
} from "./index.js";

// Cria um trigger que recusa, com P0001, o comando descrito por `when`.
async function rejectWhen(
	pool: Pool,
	table: "jobs" | "executions" | "execution_steps",
	event: "insert" | "update",
	when: string,
): Promise<() => Promise<void>> {
	await pool.query(`create function reject_fictitious() returns trigger
		language plpgsql as $$
		begin
			raise exception 'fictitious failure' using errcode = 'P0001';
		end;
		$$`);
	await pool.query(`create trigger reject_fictitious_trg
		before ${event} on ${table}
		for each row when (${when})
		execute function reject_fictitious()`);
	return async () => {
		await pool.query(`drop trigger reject_fictitious_trg on ${table}`);
		await pool.query("drop function reject_fictitious()");
	};
}

describe("recordStepResult atomicity", () => {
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

	it("keeps everything when the successor insert fails, and the recapture completes it", async () => {
		const { pool, db } = database;
		const { executionId, jobId } = await triggeredExecution(db, pool);
		const job = await capture("t");
		const drop = await rejectWhen(pool, "jobs", "insert", "true");
		try {
			const before = await queueSnapshot(pool, executionId);

			await expect(
				recordStepResult(db, leaseOf(job), {
					status: "succeeded",
					output: {},
				}),
			).rejects.toMatchObject({ code: "P0001" });

			// A etapa continua `running`, sem saída; o job, com o mesmo lease.
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		} finally {
			await drop();
		}

		// Sem o erro e com o lease vencido, a recaptura faz a tentativa 2 (ENG-J07).
		await expireLease(pool, jobId);
		const second = await capture("t");
		expect(second.attempt).toBe(2);
		expect(
			await recordStepResult(db, leaseOf(second), {
				status: "succeeded",
				output: {},
			}),
		).toEqual({ ok: true, outcome: "advanced", nextNodeId: "is_priority" });
		expect(
			(await attemptsOf(pool, executionId)).map((a) => [
				a.number,
				a.status,
			]),
		).toEqual([
			[1, "abandoned"],
			[2, "succeeded"],
		]);
	});

	it("keeps everything when the execution cannot complete", async () => {
		const { pool, db } = database;
		const { executionId } = await triggeredExecution(db, pool);
		const first = await capture("t");
		await recordStepResult(db, leaseOf(first), {
			status: "succeeded",
			output: {},
		});
		const job = await capture("is_priority");
		const drop = await rejectWhen(
			pool,
			"executions",
			"update",
			"new.status = 'succeeded'",
		);
		try {
			const before = await queueSnapshot(pool, executionId);

			await expect(
				recordStepResult(db, leaseOf(job), {
					status: "succeeded",
					output: { result: false },
				}),
			).rejects.toMatchObject({ code: "P0001" });

			// Nem a conclusão da etapa nem o ramo pulado ficaram gravados.
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		} finally {
			await drop();
		}
	});

	it("keeps everything when the step cannot go back to queued on a retry", async () => {
		const { pool, db } = database;
		const { executionId } = await triggeredExecution(db, pool);
		const job = await capture("t");
		const drop = await rejectWhen(
			pool,
			"execution_steps",
			"update",
			"old.status = 'running' and new.status = 'queued'",
		);
		try {
			const before = await queueSnapshot(pool, executionId);

			await expect(
				recordStepResult(
					db,
					leaseOf(job),
					{ status: "failed", code: "fault_injected" },
					{ random: () => 0.5 },
				),
			).rejects.toMatchObject({ code: "P0001" });

			// A tentativa e o job, alterados antes da etapa, também voltaram.
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		} finally {
			await drop();
		}
	});
});
