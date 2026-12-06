// Publicação de um grafo já lido (ENG-P01, P02, P15 e P17).
import { validateGraph, type JsonNode } from "@flowops/workflow-engine";
import { and, eq, sql } from "drizzle-orm";
import { workflowVersions } from "../schema/tables.js";
import type { GraphInvalid, Published, PublishGraphResult } from "./results.js";
import {
	inReadCommitted,
	lockWorkflow,
	type Database,
	type LockedWorkflow,
	type Transaction,
} from "./workflow-lock.js";

export type PublishGraphInput = {
	organizationId: string;
	workflowId: string;
	// Saída do leitor do motor, rodado por quem chama com limite de 38 níveis
	// (ENG-L01 e P20). Assim, um corpo ilegível é recusado sem consultar o banco
	// (ENG-P22).
	graph: JsonNode;
	// Sem valor padrão, e a operação não lê o ambiente: quem chama informa a política
	// (ENG-F01).
	faultInjectionEnabled: boolean;
};

export function publishGraph(
	db: Database,
	input: PublishGraphInput,
): Promise<PublishGraphResult> {
	return inReadCommitted(db, async (tx) => {
		const workflow = await lockWorkflow(
			tx,
			input.organizationId,
			input.workflowId,
		);
		if (!workflow) return { ok: false, code: "workflow_not_found" };
		// O arquivamento vem antes da validação (ENG-P17): num workflow arquivado, a
		// resposta é sempre 409, qualquer que seja o grafo, e não um 422 que leve o
		// cliente a corrigir um grafo que nunca poderá ser publicado.
		if (workflow.archivedAt !== null)
			return { ok: false, code: "workflow_archived" };
		return publishLocked(
			tx,
			workflow,
			input.graph,
			input.faultInjectionEnabled,
		);
	});
}

// Passos 4 a 6 da publicação, comuns ao publishGraph, ao publishDraft e ao seed.
// Pré-condição: o workflow está travado nesta transação e não está arquivado.
export async function publishLocked(
	tx: Transaction,
	workflow: LockedWorkflow,
	graph: JsonNode,
	faultInjectionEnabled: boolean,
): Promise<Published | GraphInvalid> {
	const validation = validateGraph(graph, { faultInjectionEnabled });
	if (!validation.ok)
		return { ok: false, code: "graph_invalid", errors: validation.errors };

	// Comando seguinte à trava: em READ COMMITTED, ele já vê a versão que outra
	// publicação confirmou enquanto esta esperava. Lido antes da trava, o número
	// repetiria o dela, e a gravação falharia na única (workflow_id, number).
	const [last] = await tx
		.select({
			number: sql<number>`coalesce(max(${workflowVersions.number}), 0)`.mapWith(
				Number,
			),
		})
		.from(workflowVersions)
		.where(
			and(
				eq(workflowVersions.organizationId, workflow.organizationId),
				eq(workflowVersions.workflowId, workflow.workflowId),
			),
		);

	const [version] = await tx
		.insert(workflowVersions)
		.values({
			organizationId: workflow.organizationId,
			workflowId: workflow.workflowId,
			// A primeira versão é a 1.
			number: (last?.number ?? 0) + 1,
			// O valor normalizado que a validação devolveu, com os números já
			// convertidos para Number, e nunca o texto recebido (ENG-P02).
			graph: validation.graph,
			// clock_timestamp() é a hora da gravação. O padrão now() é a hora do início
			// da transação, anterior à espera pela trava: uma publicação que esperou
			// ficaria com uma data anterior à da que a fez esperar. Mesmo assim, a ordem
			// das versões é a do `number`; o relógio do servidor pode ser ajustado, e o
			// `created_at` é só informativo.
			createdAt: sql`clock_timestamp()`,
		})
		.returning({
			id: workflowVersions.id,
			number: workflowVersions.number,
		});
	if (!version) throw new Error("the version insert returned no row");
	return { ok: true, versionId: version.id, number: version.number };
}
