// Gravação do resultado de uma etapa sob o fencing (ENG-J06 a J11, S05, S06, S08, S09,
// S11, S12 e S15): sucesso, erro com retentativa e falha definitiva.
import {
	decideRetry,
	planStepSuccess,
	type JsonValue,
} from "@flowops/workflow-engine";
import { ProjectError } from "../errors.js";
import type { Database, Transaction } from "../operations/workflow-lock.js";
import { readExecutionPlan } from "./execution-plan.js";
import { withLease } from "./lease.js";
import type {
	Lease,
	LeasedJob,
	RecordStepResultOptions,
	RecordStepResultResult,
	StepResult,
} from "./results.js";
import { expectRows, query, single } from "./sql.js";
import { failStepTerminally } from "./terminal-failure.js";

type FailureCode = Extract<StepResult, { status: "failed" }>["code"];

// Os códigos que um `StepResult` pode trazer. Um `Record` sobre o tipo obriga a lista a
// acompanhar o motor: um código novo sem entrada aqui não compila.
const FAILURE_CODES: Record<FailureCode, true> = {
	fault_injected: true,
	fault_injection_disabled: true,
	transform_path_missing: true,
	output_too_large: true,
	output_unicode_invalid: true,
	output_too_deep: true,
	step_timeout: true,
	step_internal_error: true,
};

// O resultado copiado na entrada. Daí em diante a operação só usa esta cópia.
type CopiedResult =
	| {
			status: "succeeded";
			// O texto JSON que será gravado e o valor lido desse mesmo texto, que decide o
			// ramo: os dois são o mesmo dado, e nenhum depende mais do objeto de quem chamou.
			outputText: string;
			output: JsonValue;
	  }
	| {
			status: "failed";
			code: Exclude<FailureCode, "transform_path_missing">;
	  }
	| {
			status: "failed";
			code: "transform_path_missing";
			field: string;
			path: string;
	  };

// Copia o resultado, de forma síncrona. Um resultado impossível lança exceção aqui,
// antes de qualquer acesso ao banco. As mensagens não trazem a saída nem o input.
function copyResult(result: StepResult): CopiedResult {
	// Lido uma vez: cada leitura de um campo pode ver um valor diferente.
	const status: unknown = result.status;
	if (status === "succeeded") {
		const output: unknown = (result as { output?: unknown }).output;
		if (output === undefined)
			throw new ProjectError("resultado sem saída para gravar.");
		let outputText: unknown;
		try {
			outputText = JSON.stringify(output);
		} catch {
			// A mensagem original de um ciclo cita as chaves da saída.
			throw new ProjectError("a saída não pôde ser convertida em JSON.");
		}
		if (typeof outputText !== "string")
			throw new ProjectError("a saída não pôde ser convertida em JSON.");
		return {
			status,
			outputText,
			output: JSON.parse(outputText) as JsonValue,
		};
	}
	if (status === "failed") {
		const failure = result as {
			code?: unknown;
			field?: unknown;
			path?: unknown;
		};
		const code = failure.code;
		if (typeof code !== "string" || !Object.hasOwn(FAILURE_CODES, code))
			throw new ProjectError(
				"resultado com código de erro desconhecido.",
			);
		if (code === "transform_path_missing") {
			const { field, path } = failure;
			if (typeof field !== "string" || typeof path !== "string")
				throw new ProjectError(
					"transform_path_missing sem campo ou caminho.",
				);
			return { status, code, field, path };
		}
		return {
			status,
			code: code as Exclude<FailureCode, "transform_path_missing">,
		};
	}
	// `canceled` e qualquer outro estado: não há o que gravar (o MVP não grava
	// `canceled`).
	throw new ProjectError("resultado com estado que não se grava.");
}

// Grava o resultado da etapa do `lease`, sob o fencing do `withLease`, numa transação
// só. Lease perdido (ENG-J06 e J17) → `lease_lost`, e nada é gravado.
//
// Por que o resultado é copiado antes do primeiro `await`: a operação pode esperar a
// trava do job. Se o objeto fosse lido depois, quem chamou poderia tê-lo alterado
// durante a espera, e a operação gravaria um valor e seguiria o ramo de outro. A
// cópia é feita aqui, sincronamente, quando a operação é chamada.
//
// Por que um resultado impossível lança exceção em vez de virar `step_internal_error`:
// condição sem `result` booleano, estado inconsistente, sorteio fora de [0, 1) ou falha
// do banco são defeitos nossos ou do ambiente, e não da etapa. Gravá-los como erro da
// etapa os esconderia num histórico que parece normal. A exceção desfaz a transação; o
// job continua `running` até o lease vencer, e a recaptura cuida dele (J13 e J14).
//
// Se a conexão cair durante o COMMIT, quem chamou não sabe se a gravação valeu.
// Repetir a chamada é seguro: se valeu, o job já não tem este lease, e a resposta é
// `lease_lost`.
export async function recordStepResult(
	db: Database,
	lease: Lease,
	result: StepResult,
	options?: RecordStepResultOptions,
): Promise<RecordStepResultResult> {
	const copied = copyResult(result);
	const random = options?.random ?? Math.random;

	const written = await withLease(db, lease, (tx, job, ts) => {
		if (copied.status === "succeeded")
			return recordSuccess(tx, job, ts, copied);
		return recordFailure(tx, job, ts, copied, random);
	});
	return written.ok ? written.value : written;
}

// Conclusão com sucesso (ENG-J07, S05, S09, S11 e S15).
//
// Por que tudo vai na mesma transação: conclusão, etapas puladas e sucessor (ou o fim
// da execução) são um passo só. Separados, uma falha no meio deixaria uma etapa
// `succeeded` sem sucessor nem fim, e a execução ficaria `running` para sempre, sem
// job ativo que a recaptura pudesse retomar. Juntos, uma falha desfaz tudo, o job
// continua `running`, e a recaptura repete a etapa.
async function recordSuccess(
	tx: Transaction,
	job: LeasedJob,
	ts: string,
	result: Extract<CopiedResult, { status: "succeeded" }>,
): Promise<RecordStepResultResult> {
	const { organizationId, executionId, nodeId } = job;
	// O plano decide pelo valor lido do texto que será gravado. Condição sem `result`
	// booleano lança exceção aqui, antes de qualquer gravação.
	const plan = planStepSuccess(
		await readExecutionPlan(tx, job),
		nodeId,
		result.output,
	);

	// 1. A tentativa atual. O número vem do `attempt_count` lido do banco, sob a trava
	// do job, e não de quem chama: um número errado encerraria outra tentativa, ou
	// nenhuma.
	const attempt = await query(
		tx,
		`update step_attempts a
		set status = 'succeeded', finished_at = $5::timestamptz
		from execution_steps s
		where s.organization_id = $1 and s.execution_id = $2 and s.node_id = $3
			and a.organization_id = s.organization_id and a.step_id = s.id
			and a.number = $4 and a.status = 'running'`,
		[organizationId, executionId, nodeId, job.attempt, ts],
	);
	expectRows(attempt.rowCount, 1, "conclusão da tentativa");

	// 2. O job termina antes de o sucessor entrar. O índice `jobs_active_execution_idx`
	// admite um só job ativo por execução (ENG-S15): com este ainda `running`, a
	// inserção do sucessor seria recusada.
	const finishedJob = await query(
		tx,
		`update jobs set status = 'succeeded', lease_token = null, locked_until = null
		where id = $1 and organization_id = $2 and status = 'running'`,
		[job.jobId, organizationId],
	);
	expectRows(finishedJob.rowCount, 1, "conclusão do job");

	// 3. A etapa, com a saída. O texto vai como parâmetro e vira `jsonb` no banco; o
	// JSON `null` é uma saída válida e diferente do NULL do SQL.
	const step = await query(
		tx,
		`update execution_steps set status = 'succeeded', output = $4::jsonb
		where organization_id = $1 and execution_id = $2 and node_id = $3
			and status = 'running'`,
		[organizationId, executionId, nodeId, result.outputText],
	);
	expectRows(step.rowCount, 1, "conclusão da etapa");

	// 4. O ramo não escolhido de uma condição (ENG-S09): toda a subárvore, ainda
	// `queued`. O número de linhas tem de ser o do plano.
	const skipped = await query(
		tx,
		`update execution_steps
		set status = 'skipped', skip_reason = 'branch_not_taken'
		where organization_id = $1 and execution_id = $2
			and node_id = any($3::text[]) and status = 'queued'`,
		[organizationId, executionId, plan.skipped.map((skip) => skip.nodeId)],
	);
	expectRows(skipped.rowCount, plan.skipped.length, "etapas puladas");

	// 5a. Com sucessor: o job dele entra na fila, com `run_at` imediato (o `ts`) e
	// `attempt_count` 0. O `created_at` também é o `ts`, e não o now() do início da
	// transação. O SELECT confere que a etapa do sucessor está `queued` e que a execução
	// segue `running`; sem isso, nenhuma linha entra, e a conferência desfaz tudo.
	if (plan.next !== null) {
		const successor = await query(
			tx,
			`insert into jobs (organization_id, execution_id, node_id, status, run_at, created_at)
			select s.organization_id, s.execution_id, s.node_id, 'queued',
				$4::timestamptz, $4::timestamptz
			from execution_steps s
			join executions e on e.organization_id = s.organization_id
				and e.id = s.execution_id
			where s.organization_id = $1 and s.execution_id = $2 and s.node_id = $3
				and s.status = 'queued' and e.status = 'running'`,
			[organizationId, executionId, plan.next, ts],
		);
		expectRows(successor.rowCount, 1, "job sucessor");
		return { ok: true, outcome: "advanced", nextNodeId: plan.next };
	}

	// 5b. Sem sucessor: a execução termina (ENG-S11), só se nenhuma etapa dela ficou
	// `queued` ou `running` (ENG-S15).
	const execution = await query(
		tx,
		`update executions set status = 'succeeded', finished_at = $3::timestamptz
		where organization_id = $1 and id = $2 and status = 'running'
			and not exists (
				select 1 from execution_steps
				where organization_id = $1 and execution_id = $2
					and status in ('queued', 'running')
			)`,
		[organizationId, executionId, ts],
	);
	expectRows(execution.rowCount, 1, "conclusão da execução");
	return { ok: true, outcome: "completed" };
}

// Falha da etapa: retentativa (ENG-S06, J09 e J10) ou falha definitiva (S08 e J11).
async function recordFailure(
	tx: Transaction,
	job: LeasedJob,
	ts: string,
	result: Extract<CopiedResult, { status: "failed" }>,
	random: () => number,
): Promise<RecordStepResultResult> {
	// A decisão usa o número da tentativa lido do banco. Um sorteio fora de [0, 1)
	// lança exceção (RangeError do motor) e desfaz a transação.
	const decision = decideRetry({
		code: result.code,
		attempt: job.attempt,
		random,
	});

	if (decision.kind === "fail") {
		await failStepTerminally(
			tx,
			job,
			ts,
			result.code === "transform_path_missing"
				? {
						attempt: "failed",
						errorCode: result.code,
						field: result.field,
						path: result.path,
					}
				: { attempt: "failed", errorCode: result.code },
		);
		return { ok: true, outcome: "failed" };
	}

	const { organizationId, executionId, nodeId } = job;

	// 1. A tentativa atual fica `failed`, com o código: o erro mora na tentativa.
	const attempt = await query(
		tx,
		`update step_attempts a
		set status = 'failed', error_code = $5, finished_at = $6::timestamptz
		from execution_steps s
		where s.organization_id = $1 and s.execution_id = $2 and s.node_id = $3
			and a.organization_id = s.organization_id and a.step_id = s.id
			and a.number = $4 and a.status = 'running'`,
		[organizationId, executionId, nodeId, job.attempt, result.code, ts],
	);
	expectRows(attempt.rowCount, 1, "falha da tentativa");

	// 2. O mesmo job volta à fila (ENG-J01): retentativas reutilizam o job, e a
	// unicidade (execução, nó) recusaria um segundo. Sem token nem prazo; o
	// `attempt_count` não muda, porque conta tentativas começadas, e a próxima captura
	// o incrementa. O `run_at` é o `ts` mais a espera, somada no SQL, para manter os
	// microssegundos do relógio do banco.
	const requeued = single(
		await query<{ run_at: string }>(
			tx,
			`update jobs
			set status = 'queued', lease_token = null, locked_until = null,
				run_at = $3::timestamptz + $4::integer * interval '1 millisecond'
			where id = $1 and organization_id = $2 and status = 'running'
			returning run_at::text`,
			[job.jobId, organizationId, ts, decision.delayMs],
		),
		"retentativa do job",
	);

	// 3. A etapa volta a `queued`, sem `error_code` nem saída: ela não terminou, e o
	// CHECK só admite código numa etapa `failed`. O erro desta tentativa fica na
	// própria tentativa.
	const step = await query(
		tx,
		`update execution_steps set status = 'queued'
		where organization_id = $1 and execution_id = $2 and node_id = $3
			and status = 'running'`,
		[organizationId, executionId, nodeId],
	);
	expectRows(step.rowCount, 1, "retorno da etapa à fila");

	// 4. A execução continua `running`, e isso é conferido.
	const execution = await query(
		tx,
		`select id from executions
		where organization_id = $1 and id = $2 and status = 'running'`,
		[organizationId, executionId],
	);
	expectRows(execution.rowCount, 1, "estado da execução");

	return { ok: true, outcome: "retry_scheduled", runAt: requeued.run_at };
}
