// Seed fictício do ambiente local: uma organização, um workflow e o G1 publicado
// pelo mesmo caminho da publicação direta (ENG-L01 e P02). O comando que o chama é
// da 2.6b.
import { readJson } from "@flowops/workflow-engine";
import { and, eq } from "drizzle-orm";
import { ProjectError } from "../errors.js";
import {
	organizations,
	workflows,
	workflowVersions,
} from "../schema/tables.js";
import { publishLocked } from "./publish.js";
import {
	GRAPH_MAX_DEPTH,
	inReadCommitted,
	lockWorkflow,
	type Database,
} from "./workflow-lock.js";

// IDs fixos, no formato UUIDv7, para o seed poder rodar de novo sem duplicar nada.
export const SEED_ORGANIZATION_ID = "0193a5c0-0000-7000-8000-000000000001";
export const SEED_WORKFLOW_ID = "0193a5c0-0000-7000-8000-000000000002";

// G1 da especificação (engine.md, seção 1), como texto: é o rascunho do workflow e,
// depois do leitor e da validação, a versão 1.
export const SEED_GRAPH = `{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "is_priority", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": 50000 } },
		{ "id": "set_priority", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" }, "priority": { "value": "high" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "is_priority" },
		{ "id": "e2", "source": "is_priority", "target": "set_priority", "sourceOutput": "true" }
	]
}
`;

// Pode rodar de novo, inclusive ao mesmo tempo: não duplica nada, não cria outra
// versão e não desfaz uma edição local do rascunho. Uma recusa da publicação lança
// ProjectError, e a transação inteira é desfeita.
export async function seedLocalData(db: Database): Promise<void> {
	const read = readJson(SEED_GRAPH, {
		mode: "document",
		maxDepth: GRAPH_MAX_DEPTH,
	});
	if (!read.ok) throw new ProjectError("o grafo do seed é ilegível.");

	await inReadCommitted(db, async (tx) => {
		// ON CONFLICT DO NOTHING: uma linha já existente, inclusive com o rascunho
		// editado, fica como está. Duas execuções ao mesmo tempo não se atropelam: a
		// segunda espera a primeira confirmar a linha e então não insere nada.
		await tx
			.insert(organizations)
			.values({
				id: SEED_ORGANIZATION_ID,
				name: "Fictitious Organization",
			})
			.onConflictDoNothing({ target: organizations.id });
		await tx
			.insert(workflows)
			.values({
				id: SEED_WORKFLOW_ID,
				organizationId: SEED_ORGANIZATION_ID,
				name: "Fictitious priority flow",
				draftGraph: SEED_GRAPH,
				draftLayout: "{}",
			})
			.onConflictDoNothing({ target: workflows.id });

		const workflow = await lockWorkflow(
			tx,
			SEED_ORGANIZATION_ID,
			SEED_WORKFLOW_ID,
			"update",
		);
		if (!workflow)
			throw new ProjectError(
				"o workflow do seed não pertence à organização do seed.",
			);

		// Lido depois da trava: uma execução que esperou vê a versão que a outra
		// publicou e não publica de novo.
		const [existing] = await tx
			.select({ id: workflowVersions.id })
			.from(workflowVersions)
			.where(
				and(
					eq(workflowVersions.organizationId, SEED_ORGANIZATION_ID),
					eq(workflowVersions.workflowId, SEED_WORKFLOW_ID),
				),
			)
			.limit(1);
		if (existing) return;

		if (workflow.archivedAt !== null)
			throw new ProjectError(
				"a publicação do seed foi recusada (código: workflow_archived).",
			);
		// O seed segue as regras da publicação direta, com a falha controlada
		// desligada (ENG-P02).
		const result = await publishLocked(tx, workflow, read.node, false);
		if (!result.ok)
			throw new ProjectError(
				`a publicação do seed foi recusada (código: ${result.code}).`,
			);
	});
}
