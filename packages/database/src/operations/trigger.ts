// Disparo manual de um workflow (ENG-P06, P09, P12, P15, P16, F05, S01, S02 e J02).
import {
	createExecutionPlan,
	prepareInput,
	type JsonNode,
	type StructuralGraph,
} from "@flowops/workflow-engine";
import { and, desc, eq, sql } from "drizzle-orm";
import {
	executions,
	executionSteps,
	jobs,
	workflowVersions,
} from "../schema/tables.js";
import type { TriggerWorkflowResult } from "./results.js";
import {
	inReadCommitted,
	lockWorkflow,
	type Database,
} from "./workflow-lock.js";

export type TriggerWorkflowInput = {
	organizationId: string;
	workflowId: string;
	// Saída do leitor do motor, rodado por quem chama com limite de 32 níveis
	// (ENG-L01 e P14). Um input fundo demais é recusado antes de consultar o banco.
	input: JsonNode;
	// Sem valor padrão, e a operação não lê o ambiente: quem chama informa a política
	// (ENG-F01).
	faultInjectionEnabled: boolean;
};

// Cria a execução `queued` da última versão publicada, uma etapa `queued` por nó e o
// job do gatilho. As recusas seguem a ordem da ENG-P12 e param na primeira.
//
// Tudo numa transação só (ENG-J02): se a gravação das etapas ou do job falhar, a
// execução também é desfeita. Uma execução sem job ficaria `queued` para sempre,
// porque nenhum worker a encontraria; uma etapa sem execução não teria sentido.
export function triggerWorkflow(
	db: Database,
	input: TriggerWorkflowInput,
): Promise<TriggerWorkflowResult> {
	return inReadCommitted(db, async (tx) => {
		// 1. Trava FOR SHARE (ENG-P15): disparos do mesmo workflow não esperam um pelo
		// outro, mas esperam a publicação e o arquivamento, que usam FOR UPDATE, e são
		// esperados por eles. A trava dura até o commit, que já inclui a execução, as
		// etapas e o job: quando um arquivamento termina de esperar, o disparo que o
		// fez esperar já está gravado por inteiro.
		const workflow = await lockWorkflow(
			tx,
			input.organizationId,
			input.workflowId,
			"share",
		);
		if (!workflow) return { ok: false, code: "workflow_not_found" };
		if (workflow.archivedAt !== null)
			return { ok: false, code: "workflow_archived" };

		// 2. A versão é lida só agora, num comando seguinte à trava. Em READ COMMITTED,
		// o snapshot deste comando já inclui a versão que uma publicação confirmou
		// enquanto o disparo esperava. Lida antes da trava, seria a anterior, ou
		// nenhuma, e o disparo responderia `workflow_not_published` por engano.
		const [version] = await tx
			.select({ id: workflowVersions.id, graph: workflowVersions.graph })
			.from(workflowVersions)
			.where(
				and(
					eq(
						workflowVersions.organizationId,
						workflow.organizationId,
					),
					eq(workflowVersions.workflowId, workflow.workflowId),
				),
			)
			.orderBy(desc(workflowVersions.number))
			.limit(1);
		if (!version) return { ok: false, code: "workflow_not_published" };

		// O grafo foi validado na publicação e a versão é imutável (trigger da 0002):
		// não há validação de novo, e o disparo depende dela. O plano aplica só algumas
		// verificações de topologia (nós, extremidades das arestas, gatilho único e
		// alcance) e lança exceção quando uma delas falha; nesse caso, nada é gravado.
		// Ele não confere o schemaVersion nem a configuração dos nós. Da saída de cada
		// aresta, só confere se o sourceOutput está presente conforme o tipo do nó: os
		// valores "true" e "false" são conferidos na publicação.
		const plan = createExecutionPlan(version.graph as StructuralGraph);

		// 3. Flag (ENG-F05). Todo nó da versão é alcançável a partir do gatilho, então
		// o nó conta em qualquer ramo, mesmo num que a execução não vá tomar. O mapa do
		// plano mantém a ordem do grafo.
		if (!input.faultInjectionEnabled) {
			const nodeIds = [...plan.nodes]
				.filter(([, node]) => node.type === "fault_injection")
				.map(([nodeId]) => nodeId);
			if (nodeIds.length > 0)
				return { ok: false, code: "fault_injection_disabled", nodeIds };
		}

		// 4. Input: tamanho (ENG-P07) e depois conteúdo (P10 e P11).
		const prepared = prepareInput(input.input);
		if (!prepared.ok) return prepared;

		// 5. Gravação. clock_timestamp() é a hora da gravação. O now() é a hora do
		// início da transação, anterior à espera pela trava: um disparo que esperou
		// uma publicação ficaria com data anterior à da versão que ele executa.
		const [execution] = await tx
			.insert(executions)
			.values({
				organizationId: workflow.organizationId,
				workflowId: workflow.workflowId,
				versionId: version.id,
				status: "queued",
				triggerKind: "manual",
				reprocessedFrom: null,
				// Conversão explícita: o Drizzle grava um `null` do JavaScript como NULL
				// do SQL, que a coluna recusa, e não como o JSON `null`, que é um input
				// válido (ENG-P07). O texto do JSON.stringify vira jsonb no banco, e o
				// mesmo caminho vale para qualquer outro valor.
				input: sql`${JSON.stringify(prepared.value)}::jsonb`,
				createdAt: sql`clock_timestamp()`,
			})
			.returning({ id: executions.id });
		if (!execution) throw new Error("the execution insert returned no row");

		// Uma etapa por nó, num só INSERT (ENG-S02).
		await tx.insert(executionSteps).values(
			[...plan.nodes.keys()].map((nodeId) => ({
				organizationId: workflow.organizationId,
				executionId: execution.id,
				nodeId,
				status: "queued",
				createdAt: sql`clock_timestamp()`,
			})),
		);

		// O primeiro job é o do gatilho, a raiz do plano. É o único job ativo da
		// execução (ENG-S15); os sucessores são criados pela 2.5.
		await tx.insert(jobs).values({
			organizationId: workflow.organizationId,
			executionId: execution.id,
			nodeId: plan.root,
			status: "queued",
			runAt: sql`clock_timestamp()`,
			attemptCount: 0,
		});

		return { ok: true, executionId: execution.id, versionId: version.id };
	});
}
