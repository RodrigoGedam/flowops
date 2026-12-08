// Falha terminal de uma etapa (ENG-S08, S10, S12, J11 e J14).
import {
	createExecutionPlan,
	planTerminalFailure,
	type StepFailureCode,
	type StructuralGraph,
} from "@flowops/workflow-engine";
import type { Transaction } from "../operations/workflow-lock.js";
import type { LeasedJob } from "./results.js";
import { expectRows, query, single } from "./sql.js";

// Como termina a tentativa atual:
// - `failed`: a etapa falhou com um erro do motor, sem retentativa ou na 4ª tentativa.
//   O `step_attempts_exhausted` fica de fora: ele só existe no caso abaixo. O
//   `transform_path_missing` leva o campo e o caminho da configuração (ENG-T04), e só
//   ele: o tipo recusa `field` e `path` com outro código, e o código sem eles;
// - `abandoned`: a 4ª tentativa perdeu o lease (ENG-J14). A tentativa fica com
//   `lease_expired`, e a etapa com `step_attempts_exhausted`.
export type TerminalOutcome =
	| {
			attempt: "failed";
			errorCode: Exclude<
				StepFailureCode,
				"step_attempts_exhausted" | "transform_path_missing"
			>;
	  }
	| {
			attempt: "failed";
			errorCode: "transform_path_missing";
			field: string;
			path: string;
	  }
	| { attempt: "abandoned" };

// Grava a falha terminal inteira, sempre com o relógio `ts` da transação:
// 1. a tentativa atual encerrada;
// 2. o job `failed`, sem lease;
// 3. a etapa `failed`, com o código;
// 4. os descendentes `skipped` (`upstream_failed`), conforme o plano do motor sobre o
//    grafo da versão;
// 5. a execução `failed`, com `finished_at`.
//
// Só roda numa transação que já travou a linha do job: a captura (J14) e, a partir da
// 2.5b, o `withLease`. Por isso não trava nada antes: a trava do job vem sempre
// primeiro, e quem chega depois para nela. Tudo vai na mesma transação de quem chamou,
// e qualquer exceção desfaz o conjunto: não existe etapa `failed` numa execução que
// continua `running`, nem execução `failed` com etapa ainda `queued` (ENG-S15).
//
// A fila é global, mas cada gravação filtra pela organização do job: mesmo com um ID
// errado, a operação não alcança linhas de outra organização.
export async function failStepTerminally(
	tx: Transaction,
	job: LeasedJob,
	ts: string,
	outcome: TerminalOutcome,
): Promise<void> {
	const { organizationId, executionId, nodeId } = job;
	const attemptStatus = outcome.attempt;
	const attemptCode =
		outcome.attempt === "failed" ? outcome.errorCode : "lease_expired";
	const stepCode =
		outcome.attempt === "failed"
			? outcome.errorCode
			: "step_attempts_exhausted";
	// Nulos fora do `transform_path_missing`, como os CHECKs da etapa exigem.
	const missing =
		outcome.attempt === "failed" &&
		outcome.errorCode === "transform_path_missing"
			? { field: outcome.field, path: outcome.path }
			: { field: null, path: null };

	// 1. A tentativa em andamento, a de número `attempt_count`.
	const attempt = await query(
		tx,
		`update step_attempts a
		set status = $5, error_code = $6, finished_at = $7::timestamptz
		from execution_steps s
		where s.organization_id = $1 and s.execution_id = $2 and s.node_id = $3
			and a.organization_id = s.organization_id and a.step_id = s.id
			and a.number = $4 and a.status = 'running'`,
		[
			organizationId,
			executionId,
			nodeId,
			job.attempt,
			attemptStatus,
			attemptCode,
			ts,
		],
	);
	expectRows(attempt.rowCount, 1, "encerramento da tentativa");

	// 2. O job sai da fila: sem token nem prazo, como o CHECK exige fora de `running`.
	const failedJob = await query(
		tx,
		`update jobs set status = 'failed', lease_token = null, locked_until = null
		where id = $1 and organization_id = $2 and status = 'running'`,
		[job.jobId, organizationId],
	);
	expectRows(failedJob.rowCount, 1, "falha do job");

	// 3. A etapa, com o campo e o caminho quando o código é `transform_path_missing`.
	const step = await query(
		tx,
		`update execution_steps
		set status = 'failed', error_code = $4, error_field = $5, error_path = $6
		where organization_id = $1 and execution_id = $2 and node_id = $3
			and status = 'running'`,
		[
			organizationId,
			executionId,
			nodeId,
			stepCode,
			missing.field,
			missing.path,
		],
	);
	expectRows(step.rowCount, 1, "falha da etapa");

	// 4. Os descendentes. O plano vem do grafo da versão que a execução fixou, e não do
	// rascunho nem da última versão. A versão é imutável (trigger da 0002) e foi
	// validada na publicação; o plano só confere a topologia e lança exceção se ela
	// estiver errada (limitação aceita: veja a nota técnica da 2.4b).
	const version = single(
		await query<{ graph: StructuralGraph }>(
			tx,
			`select v.graph
			from executions e
			join workflow_versions v on v.organization_id = e.organization_id
				and v.workflow_id = e.workflow_id and v.id = e.version_id
			where e.organization_id = $1 and e.id = $2`,
			[organizationId, executionId],
		),
		"leitura da versão",
	);
	const plan = planTerminalFailure(
		createExecutionPlan(version.graph),
		nodeId,
	);
	// Todo descendente de uma etapa em andamento ainda está `queued`: nenhum chegou a
	// rodar. Um número diferente do plano é estado inconsistente.
	const skipped = await query(
		tx,
		`update execution_steps
		set status = 'skipped', skip_reason = 'upstream_failed'
		where organization_id = $1 and execution_id = $2
			and node_id = any($3::text[]) and status = 'queued'`,
		[organizationId, executionId, plan.skipped.map((skip) => skip.nodeId)],
	);
	expectRows(skipped.rowCount, plan.skipped.length, "etapas puladas");

	// 5. A execução (ENG-S12), só se nenhuma etapa dela ficou `queued` ou `running`.
	// Execução terminal com etapa ativa viola a ENG-S15. Uma etapa assim, fora dos
	// descendentes, é estado inconsistente (um ramo irmão que não foi pulado, por
	// exemplo): o UPDATE não altera a linha, e a conferência abaixo desfaz tudo.
	const execution = await query(
		tx,
		`update executions set status = 'failed', finished_at = $3::timestamptz
		where organization_id = $1 and id = $2 and status = 'running'
			and not exists (
				select 1 from execution_steps
				where organization_id = $1 and execution_id = $2
					and status in ('queued', 'running')
			)`,
		[organizationId, executionId, ts],
	);
	expectRows(execution.rowCount, 1, "falha da execução");
}
