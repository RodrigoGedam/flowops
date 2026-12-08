// Prova o fencing (ENG-J06) e o heartbeat (ENG-J05) no banco real. O lease é montado
// por SQL (leaseBySql), sem depender da captura, e vence por um UPDATE direto em
// `locked_until`, sem esperar 30 s. Só o cenário (c) e o do lease que vence durante
// `run` deixam o relógio do banco passar, com prazos de poucos segundos.
//
// A fila é global: cada teste começa sem execuções, e o banco é só deste arquivo.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	backendPid,
	capturableNow,
	expireLease,
	inBackground,
	leaseBySql,
	LETTERS_TOKEN,
	lockJobRow,
	queueSnapshot,
	rollbackAndRelease,
	setLeaseToken,
	triggeredExecution,
	untilLeaseExpires,
	waiterOf,
	withinDeadline,
} from "../operations/integration-fixtures.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { captureJob } from "./capture.js";
import { renewLease, withLease } from "./lease.js";
import type { Lease } from "./results.js";

const TEST_TIMEOUT_MS = 30_000;
const NO_WAIT_MS = 5_000;
const LEASE_LOST = { ok: false, code: "lease_lost" };

describe("lease fencing", () => {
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

	async function leasedJob() {
		const execution = await triggeredExecution(database.db, database.pool);
		const lease = await leaseBySql(database.pool, execution.jobId);
		return { ...execution, lease };
	}

	// Gravação de teste: o que um worker gravaria em nome do job. Marca se `run` foi
	// chamado e grava um prazo novo, conferível depois.
	function testWrite(lease: Lease) {
		const calls: string[] = [];
		const result = withLease(database.db, lease, async (tx, job, ts) => {
			calls.push(job.jobId);
			await tx.$client.query(
				`update jobs set locked_until = $2::timestamptz + interval '30 seconds'
				where id = $1`,
				[job.jobId, ts],
			);
			return ts;
		});
		return { calls, result };
	}

	// Cada cenário sem efeito roda pelos dois caminhos: o heartbeat e uma gravação de
	// teste no withLease. Nos dois, o resultado é lease_lost e nada muda.
	type Attempt = {
		label: string;
		attempt: (
			lease: Lease,
		) => Promise<{ result: unknown; calls: string[] }>;
	};
	const attempts: Attempt[] = [
		{
			label: "renewLease",
			attempt: async (lease: Lease) => ({
				result: await renewLease(database.db, lease),
				calls: [],
			}),
		},
		{
			label: "a test write in withLease",
			attempt: async (lease: Lease) => {
				const write = testWrite(lease);
				return { result: await write.result, calls: write.calls };
			},
		},
	];

	describe("heartbeat (ENG-J05)", () => {
		it("moves locked_until to the transaction clock plus 30 s and nothing else", async () => {
			const { pool, db } = database;
			const { executionId, jobId, lease } = await leasedJob();
			const before = await queueSnapshot(pool, executionId);
			const jobBefore = await pool.query<{
				attempt_count: number;
				lease_token: string;
				locked_until: string;
			}>(
				"select attempt_count, lease_token, locked_until::text from jobs where id = $1",
				[jobId],
			);
			const start = await pool.query<{ at: string }>(
				"select clock_timestamp()::text as at",
			);

			const renewed = await renewLease(db, lease);

			const end = await pool.query<{ at: string }>(
				"select clock_timestamp()::text as at",
			);
			expect(renewed).toEqual({
				ok: true,
				lockedUntil: expect.any(String) as unknown,
			});
			if (!renewed.ok) throw new Error("not renewed");
			const job = await pool.query<{
				attempt_count: number;
				lease_token: string;
				same: boolean;
				in_window: boolean;
				advanced: boolean;
			}>(
				`select attempt_count, lease_token,
					locked_until = $2::timestamptz as same,
					locked_until - interval '30 seconds' between $3::timestamptz and $4::timestamptz as in_window,
					locked_until > $5::timestamptz as advanced
				from jobs where id = $1`,
				[
					jobId,
					renewed.lockedUntil,
					start.rows[0]?.at,
					end.rows[0]?.at,
					jobBefore.rows[0]?.locked_until,
				],
			);
			expect(job.rows[0]).toEqual({
				attempt_count: jobBefore.rows[0]?.attempt_count,
				lease_token: jobBefore.rows[0]?.lease_token,
				same: true,
				in_window: true,
				advanced: true,
			});
			// Fora a linha do job, nada mudou: execução, etapas e tentativas.
			const after = await queueSnapshot(pool, executionId);
			expect(after.filter((line) => !line.includes(jobId))).toEqual(
				before.filter((line) => !line.includes(jobId)),
			);
		});
	});

	describe.each(attempts)("fencing (ENG-J06) with $label", ({ attempt }) => {
		it("(a) A loses the lease and B recaptures: A has no effect, and B's lease stays", async () => {
			const { pool } = database;
			const { executionId, jobId, lease: leaseA } = await leasedJob();
			await expireLease(pool, jobId);
			const leaseB = await leaseBySql(pool, jobId);
			expect(leaseB.leaseToken).not.toBe(leaseA.leaseToken);
			const before = await queueSnapshot(pool, executionId);

			const { result, calls } = await attempt(leaseA);

			expect(result).toEqual(LEASE_LOST);
			expect(calls).toEqual([]);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});

		it("(b) the lease expires without a recapture: A has no effect, and the job stays capturable", async () => {
			const { pool } = database;
			const { executionId, jobId, lease } = await leasedJob();
			await expireLease(pool, jobId);
			const before = await queueSnapshot(pool, executionId);

			const { result, calls } = await attempt(lease);

			expect(result).toEqual(LEASE_LOST);
			expect(calls).toEqual([]);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
			expect(await capturableNow(pool)).toEqual([jobId]);
		});

		it(
			"(c) A waits for a row lock while the lease expires: A has no effect",
			async () => {
				const { pool } = database;
				const { executionId, jobId, lease } = await leasedJob();
				// Um prazo curto, para o relógio passar dele durante a espera.
				await pool.query(
					"update jobs set locked_until = clock_timestamp() + interval '3 seconds' where id = $1",
					[jobId],
				);
				const before = await queueSnapshot(pool, executionId);
				const blocker = await lockJobRow(pool, jobId);
				let pending: ReturnType<Attempt["attempt"]> | undefined;
				try {
					const blockerPid = await backendPid(blocker);
					pending = inBackground(attempt(lease));
					// A espera de A pela trava, comprovada antes do vencimento.
					await waiterOf(pool, blockerPid);
					const valid = await pool.query<{ valid: boolean }>(
						"select locked_until > clock_timestamp() as valid from jobs where id = $1",
						[jobId],
					);
					expect(valid.rows[0]?.valid).toBe(true);

					await untilLeaseExpires(pool, jobId);
					await blocker.query("commit");

					const { result, calls } = await pending;
					expect(result).toEqual(LEASE_LOST);
					expect(calls).toEqual([]);
					expect(await queueSnapshot(pool, executionId)).toEqual(
						before,
					);
				} finally {
					try {
						await rollbackAndRelease(blocker);
					} finally {
						await pending?.catch(() => undefined);
					}
				}
			},
			TEST_TIMEOUT_MS,
		);

		it("a finished job and a missing job answer lease_lost", async () => {
			const { pool } = database;
			const { executionId, jobId, lease } = await leasedJob();
			await pool.query(
				`update jobs set status = 'failed', lease_token = null, locked_until = null
				where id = $1`,
				[jobId],
			);
			const before = await queueSnapshot(pool, executionId);

			const finished = await attempt(lease);
			const missing = await attempt({ ...lease, jobId: randomUUID() });

			expect(finished.result).toEqual(LEASE_LOST);
			expect(finished.calls).toEqual([]);
			expect(missing.result).toEqual(LEASE_LOST);
			expect(missing.calls).toEqual([]);
			// Cada recusa é um objeto novo, e não uma instância compartilhada.
			expect(finished.result).not.toBe(missing.result);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});

		// Tokens fora do formato: U+0000 (que, enviado ao banco, lançaria 22021) e um
		// texto qualquer.
		it.each([
			{ label: "U+0000", malformed: "fictitious\u0000token" },
			{ label: "any text", malformed: "fictitious-malformed-token" },
		])(
			"a malformed token ($label) answers lease_lost and writes nothing",
			async ({ malformed }) => {
				const { pool } = database;
				const { executionId, lease } = await leasedJob();
				const before = await queueSnapshot(pool, executionId);

				const result = await attempt({
					...lease,
					leaseToken: malformed,
				});

				expect(result.result).toEqual(LEASE_LOST);
				expect(result.calls).toEqual([]);
				expect(await queueSnapshot(pool, executionId)).toEqual(before);
			},
		);

		// O token em maiúsculas é um UUID válido, mas não o texto que a captura
		// devolve. O job recebe um token fixo com letras; depois da recusa, o mesmo
		// token em minúsculas é aceito, o que prova que a recusa veio das maiúsculas, e
		// não de um token diferente (FLOW-25B-04).
		it("the token in upper case answers lease_lost and writes nothing, and the lower case one is accepted", async () => {
			const { pool } = database;
			const { executionId, jobId, lease } = await leasedJob();
			await setLeaseToken(pool, jobId, LETTERS_TOKEN);
			const before = await queueSnapshot(pool, executionId);

			const upper = await attempt({
				...lease,
				leaseToken: LETTERS_TOKEN.toUpperCase(),
			});

			expect(upper.result).toEqual(LEASE_LOST);
			expect(upper.calls).toEqual([]);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);

			const lower = await attempt({
				...lease,
				leaseToken: LETTERS_TOKEN,
			});

			expect(lower.result).toMatchObject({ ok: true });
		});

		it("a malformed job ID is still an exception (22P02)", async () => {
			const { lease } = await leasedJob();

			await expect(
				attempt({ ...lease, jobId: "fictitious-malformed-id" }),
			).rejects.toMatchObject({ code: "22P02" });
		});
	});

	describe("lease object changed by the caller", () => {
		it(
			"uses the job and token read on entry, even if the caller changes the object during the lock wait",
			async () => {
				const { pool, db } = database;
				const first = await leasedJob();
				const second = await leasedJob();
				const secondBefore = await queueSnapshot(
					pool,
					second.executionId,
				);
				const lease: Lease = { ...first.lease };
				const blocker = await lockJobRow(pool, first.jobId);
				const seen: string[] = [];
				let pending: Promise<unknown> | undefined;
				try {
					const blockerPid = await backendPid(blocker);
					pending = inBackground(
						withLease(db, lease, async (tx, job, ts) => {
							seen.push(job.jobId);
							await tx.$client.query(
								`update jobs set locked_until = $2::timestamptz + interval '30 seconds'
								where id = $1`,
								[job.jobId, ts],
							);
							return ts;
						}),
					);
					// A operação espera a trava do primeiro job; só então o objeto muda.
					await waiterOf(pool, blockerPid);
					lease.jobId = second.jobId;
					lease.leaseToken = second.lease.leaseToken;
					await blocker.query("commit");

					const result = await pending;
					expect(result).toEqual({
						ok: true,
						value: expect.any(String) as unknown,
					});
					expect(seen).toEqual([first.jobId]);
					const written = await pool.query<{ written: boolean }>(
						"select locked_until = $2::timestamptz + interval '30 seconds' as written from jobs where id = $1",
						[first.jobId, (result as { value: string }).value],
					);
					expect(written.rows[0]?.written).toBe(true);
					expect(
						await queueSnapshot(pool, second.executionId),
					).toEqual(secondBefore);
				} finally {
					try {
						await rollbackAndRelease(blocker);
					} finally {
						await pending?.catch(() => undefined);
					}
				}
			},
			TEST_TIMEOUT_MS,
		);
	});

	describe("writes under a valid lease", () => {
		it(
			"keeps a write whose lease expires while run executes, and a concurrent capture skips the locked job",
			async () => {
				const { pool } = database;
				const { jobId, lease } = await leasedJob();
				// Prazo de 3 s: margem para o fencing conferir o lease e `run` começar antes
				// do vencimento, mesmo numa máquina lenta. Dentro de `run`, o teste deixa o
				// relógio passar dele.
				await pool.query(
					"update jobs set locked_until = clock_timestamp() + interval '3 seconds' where id = $1",
					[jobId],
				);

				let capture: Promise<unknown> | undefined;
				let result;
				try {
					result = await withLease(
						database.db,
						lease,
						async (tx, job, ts) => {
							// O banco passa a ver o prazo vencido, com a linha ainda travada.
							await untilLeaseExpires(pool, job.jobId);
							// O job está vencido para o banco, mas a linha segue travada: a
							// captura a pula, e não espera.
							capture = captureJob(database.db);
							expect(
								await withinDeadline(
									capture,
									NO_WAIT_MS,
									"the concurrent capture",
								),
							).toEqual({ kind: "empty" });
							await tx.$client.query(
								`update jobs set locked_until = $2::timestamptz + interval '30 seconds'
								where id = $1`,
								[job.jobId, ts],
							);
							return ts;
						},
					);
				} finally {
					// Se o prazo venceu, a captura ainda espera a trava, que o fim do
					// withLease soltou: ela termina antes do próximo teste.
					await capture?.catch(() => undefined);
				}

				// `lease_lost` aqui não prova nada sobre o vencimento durante `run`: o lease
				// venceu antes de `run` começar, e a margem foi curta para esta máquina.
				if (!result.ok)
					throw new Error(
						"the lease expired before run started; the 3 s margin was too short",
					);
				expect(result).toEqual({
					ok: true,
					value: expect.any(String) as unknown,
				});
				const job = await pool.query<{ written: boolean }>(
					"select locked_until = $2::timestamptz + interval '30 seconds' as written from jobs where id = $1",
					[jobId, result.value],
				);
				expect(job.rows[0]?.written).toBe(true);
			},
			TEST_TIMEOUT_MS,
		);

		it("passes the leased job to run and an exception in run reaches the caller with nothing written", async () => {
			const { pool } = database;
			const { organizationId, executionId, jobId, lease } =
				await leasedJob();
			const before = await queueSnapshot(pool, executionId);
			const failure = new Error("fictitious failure in run");
			const seen: unknown[] = [];

			const result = withLease(database.db, lease, async (tx, job) => {
				seen.push(job);
				await tx.$client.query(
					"update executions set status = 'failed', finished_at = clock_timestamp() where id = $1",
					[job.executionId],
				);
				throw failure;
			});

			await expect(result).rejects.toBe(failure);
			expect(seen).toEqual([
				{
					organizationId,
					jobId,
					executionId,
					nodeId: "t",
					attempt: 1,
				},
			]);
			expect(await queueSnapshot(pool, executionId)).toEqual(before);
		});
	});
});
