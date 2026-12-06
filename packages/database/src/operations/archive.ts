// Arquivamento de um workflow (ENG-P15 e P17). É definitivo no MVP: não há operação
// para desarquivar.
import { and, eq, sql } from "drizzle-orm";
import { workflows } from "../schema/tables.js";
import type { ArchiveWorkflowResult } from "./results.js";
import {
	inReadCommitted,
	lockWorkflow,
	type Database,
} from "./workflow-lock.js";

export type ArchiveWorkflowInput = {
	organizationId: string;
	workflowId: string;
};

export function archiveWorkflow(
	db: Database,
	input: ArchiveWorkflowInput,
): Promise<ArchiveWorkflowResult> {
	return inReadCommitted(db, async (tx) => {
		const workflow = await lockWorkflow(
			tx,
			input.organizationId,
			input.workflowId,
			"update",
		);
		if (!workflow) return { ok: false, code: "workflow_not_found" };
		// Arquivar de novo é sucesso: devolve a data original e não grava nada.
		if (workflow.archivedAt !== null)
			return { ok: true, archivedAt: workflow.archivedAt };

		// Um único clock_timestamp(), lido na subconsulta, vai para as duas colunas:
		// chamado duas vezes, daria dois valores diferentes. É a hora da gravação, e
		// não a do início da transação (now()), anterior à espera pela trava.
		const [row] = await tx
			.update(workflows)
			.set({
				archivedAt: sql`stamp.at`,
				updatedAt: sql`stamp.at`,
			})
			.from(sql`(select clock_timestamp() as at) as stamp`)
			.where(
				and(
					eq(workflows.id, workflow.workflowId),
					eq(workflows.organizationId, workflow.organizationId),
				),
			)
			.returning({ archivedAt: workflows.archivedAt });
		if (!row?.archivedAt)
			throw new Error("the archive update returned no date");
		return { ok: true, archivedAt: row.archivedAt };
	});
}
