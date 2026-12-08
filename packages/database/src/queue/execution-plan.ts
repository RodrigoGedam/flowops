// Plano de execução da versão fixada (ENG-P04), comum à conclusão e à falha terminal.
import {
	createExecutionPlan,
	type ExecutionPlan,
	type StructuralGraph,
} from "@flowops/workflow-engine";
import type { Transaction } from "../operations/workflow-lock.js";
import type { LeasedJob } from "./results.js";
import { query, single } from "./sql.js";

// O plano vem do grafo da versão que a execução fixou, e não do rascunho nem da última
// versão. A versão é imutável (trigger da 0002) e foi validada na publicação; o plano
// só confere a topologia e lança exceção se ela estiver errada (limitação aceita: veja
// a nota técnica da 2.4b). A leitura filtra pela organização do job.
export async function readExecutionPlan(
	tx: Transaction,
	job: LeasedJob,
): Promise<ExecutionPlan> {
	const version = single(
		await query<{ graph: StructuralGraph }>(
			tx,
			`select v.graph
			from executions e
			join workflow_versions v on v.organization_id = e.organization_id
				and v.workflow_id = e.workflow_id and v.id = e.version_id
			where e.organization_id = $1 and e.id = $2`,
			[job.organizationId, job.executionId],
		),
		"leitura da versão",
	);
	return createExecutionPlan(version.graph);
}
