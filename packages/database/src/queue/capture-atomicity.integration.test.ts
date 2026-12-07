// Tudo ou nada da falha terminal na captura (ENG-J11 e J14): um erro do banco ao
// atualizar a execução desfaz também a tentativa, o job e as etapas. O erro vem de um
// trigger criado só aqui; por isso este arquivo tem um banco próprio, e o trigger
// não aparece no teste de catálogo dos outros.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	expireLease,
	queueSnapshot,
	triggeredExecution,
} from "../operations/integration-fixtures.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { captureJob } from "./index.js";

describe("terminal failure atomicity in the capture", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		await database?.stop();
	});

	it("rejects and keeps job, steps, attempts and execution when the execution update fails", async () => {
		const { pool, db } = database;
		const { executionId, jobId } = await triggeredExecution(db, pool);
		for (let attempt = 1; attempt <= 4; attempt += 1) {
			expect(await captureJob(db)).toMatchObject({
				kind: "captured",
				job: { attempt },
			});
			await expireLease(pool, jobId);
		}
		// O erro forçado pelo banco: a execução não pode virar `failed`. O trigger só
		// existe neste banco de teste.
		await pool.query(`create function reject_failed_execution() returns trigger
			language plpgsql as $$
			begin
				raise exception 'fictitious failure' using errcode = 'P0001';
			end;
			$$`);
		await pool.query(`create trigger reject_failed_execution_trg
			before update on executions
			for each row when (new.status = 'failed')
			execute function reject_failed_execution()`);
		const before = await queueSnapshot(pool, executionId);

		await expect(captureJob(db)).rejects.toMatchObject({ code: "P0001" });

		expect(await queueSnapshot(pool, executionId)).toEqual(before);
	});
});
