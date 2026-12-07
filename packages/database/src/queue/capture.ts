// Captura de um job (ENG-J03, J04, J13, J14, S03, S04 e S07).
import { inReadCommitted, type Database } from "../operations/workflow-lock.js";
import { CAPTURE_QUERY } from "./capture-query.js";
import type { CaptureJobResult, LeasedJob } from "./results.js";
import { failStepTerminally } from "./terminal-failure.js";
import { expectRows, LEASE_INTERVAL, query, readClock, single } from "./sql.js";

// Máximo de tentativas de uma etapa: 1 inicial e 3 retentativas (ENG-J11).
const MAX_ATTEMPTS = 4;

type CapturableRow = {
	id: string;
	organization_id: string;
	execution_id: string;
	node_id: string;
	status: "queued" | "running";
	attempt_count: number;
};

// Pega o próximo job da fila e começa uma tentativa, numa transação só. A etapa
// executa fora dela (ENG-J04): a transação só registra que o job tem dono.
//
// A fila é global: um worker atende todas as organizações, e a consulta não filtra
// por organização. A partir da linha travada, a organização do job entra em toda
// leitura e gravação de etapa, tentativa, execução e versão. Assim, um ID trocado não
// alcança linhas de outra organização, e as FKs compostas recusam o resto.
export async function captureJob(db: Database): Promise<CaptureJobResult> {
	return inReadCommitted(db, async (tx) => {
		// 1. Trava o primeiro job capturável e pula os travados (capture-query.ts).
		const { rows } = await query<CapturableRow>(tx, CAPTURE_QUERY);
		const row = rows[0];
		if (!row) return { kind: "empty" };

		// 2. Relógio, num comando depois da trava: é o `ts` de tudo o que esta
		// transação grava (sql.ts, readClock).
		const ts = await readClock(tx);
		const job: LeasedJob = {
			organizationId: row.organization_id,
			jobId: row.id,
			executionId: row.execution_id,
			nodeId: row.node_id,
			attempt: row.attempt_count,
		};

		// 3. Tentativas esgotadas (ENG-J14). O lease da 4ª tentativa venceu: o worker
		// dela sumiu ou travou. Não há 5ª tentativa, então não faz sentido entregar o
		// job a ninguém. Com a linha já travada, a própria captura encerra a 4ª como
		// `abandoned` e aplica a falha terminal, sem incrementar o contador nem criar
		// tentativa. Se esperasse outro ator, a execução ficaria `running` para sempre.
		if (row.status === "running" && row.attempt_count === MAX_ATTEMPTS) {
			await failStepTerminally(tx, job, ts, { attempt: "abandoned" });
			return {
				kind: "exhausted",
				organizationId: job.organizationId,
				jobId: job.jobId,
				executionId: job.executionId,
				nodeId: job.nodeId,
			};
		}

		// 4a. Recaptura (ENG-J13): o lease da tentativa anterior venceu. Ela vira
		// `abandoned`, com o mesmo instante em que a nova começa.
		if (row.status === "running") {
			const abandoned = await query(
				tx,
				`update step_attempts a
				set status = 'abandoned', error_code = 'lease_expired', finished_at = $5::timestamptz
				from execution_steps s
				where s.organization_id = $1 and s.execution_id = $2 and s.node_id = $3
					and a.organization_id = s.organization_id and a.step_id = s.id
					and a.number = $4 and a.status = 'running'`,
				[
					job.organizationId,
					job.executionId,
					job.nodeId,
					job.attempt,
					ts,
				],
			);
			expectRows(abandoned.rowCount, 1, "abandono da tentativa anterior");
		}

		// 4b. O lease novo. O token é novo a cada captura: o worker anterior, se voltar,
		// carrega o token antigo, e o fencing o recusa (lease.ts). O `run_at` não muda.
		const leased = single(
			await query<{
				lease_token: string;
				locked_until: string;
				attempt_count: number;
			}>(
				tx,
				`update jobs
				set status = 'running', lease_token = gen_random_uuid(),
					locked_until = $4::timestamptz + ${LEASE_INTERVAL},
					attempt_count = attempt_count + 1
				where id = $1 and organization_id = $2 and status = $3
				returning lease_token, locked_until::text, attempt_count`,
				[job.jobId, job.organizationId, row.status, ts],
			),
			"lease do job",
		);

		// 4c. A etapa: `queued` → `running` (S04) na primeira captura e numa retentativa;
		// continua `running` na recaptura (S07). Nos dois casos o estado é conferido.
		const step = single(
			row.status === "queued"
				? await query<{ id: string }>(
						tx,
						`update execution_steps set status = 'running'
						where organization_id = $1 and execution_id = $2 and node_id = $3
							and status = 'queued'
						returning id`,
						[job.organizationId, job.executionId, job.nodeId],
					)
				: await query<{ id: string }>(
						tx,
						`select id from execution_steps
						where organization_id = $1 and execution_id = $2 and node_id = $3
							and status = 'running'`,
						[job.organizationId, job.executionId, job.nodeId],
					),
			"estado da etapa",
		);

		// 4d. A tentativa nova, com o número do contador. O `created_at` também é o `ts`:
		// o padrão da coluna é o now() do início da transação, anterior à captura e,
		// numa recaptura, ao fim da tentativa abandonada.
		const attempt = await query(
			tx,
			`insert into step_attempts (organization_id, step_id, number, status, started_at, created_at)
			values ($1, $2, $3, 'running', $4::timestamptz, $4::timestamptz)`,
			[job.organizationId, step.id, leased.attempt_count, ts],
		);
		expectRows(attempt.rowCount, 1, "criação da tentativa");

		// 4e. A execução: `queued` → `running` na primeira captura (S03). Nas seguintes
		// ela já está `running`, e isso também é conferido.
		const started = await query(
			tx,
			`update executions set status = 'running'
			where organization_id = $1 and id = $2 and status = 'queued'`,
			[job.organizationId, job.executionId],
		);
		if (started.rowCount === 0) {
			const running = await query(
				tx,
				`select id from executions
				where organization_id = $1 and id = $2 and status = 'running'`,
				[job.organizationId, job.executionId],
			);
			expectRows(running.rowCount, 1, "estado da execução");
		}

		return {
			kind: "captured",
			job: {
				organizationId: job.organizationId,
				jobId: job.jobId,
				executionId: job.executionId,
				stepId: step.id,
				nodeId: job.nodeId,
				attempt: leased.attempt_count,
				leaseToken: leased.lease_token,
				lockedUntil: leased.locked_until,
			},
		};
	});
}
