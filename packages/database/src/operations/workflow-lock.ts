// Trava do workflow e transação comuns à publicação, ao arquivamento e ao seed
// (ENG-P15 e ENG-P21).
import { and, eq } from "drizzle-orm";
import type { DatabaseConnection } from "../client.js";
import { workflows } from "../schema/tables.js";

export type Database = DatabaseConnection["db"];
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// Profundidade máxima do grafo recebido, no rascunho ou na publicação direta
// (ENG-L02 e ENG-P20).
export const GRAPH_MAX_DEPTH = 38;

export type LockedWorkflow = {
	organizationId: string;
	workflowId: string;
	archivedAt: Date | null;
};

// O nível vai explícito no BEGIN. A leitura do rascunho e do maior número, feita
// depois da trava, precisa de um snapshot novo a cada comando, e isso só vale em
// READ COMMITTED. Em REPEATABLE READ o snapshot é o do primeiro comando: depois de
// esperar a trava, a operação não veria o que a outra transação confirmou (e o
// PostgreSQL ainda recusaria a trava de uma linha alterada, com 40001). O padrão do
// banco pode ter sido trocado, então não dependemos dele.
export function inReadCommitted<T>(
	db: Database,
	run: (tx: Transaction) => Promise<T>,
): Promise<T> {
	return db.transaction(run, { isolationLevel: "read committed" });
}

// Primeiro comando da transação, e sozinho: SELECT ... FOR UPDATE na linha do
// workflow. Quem chega depois espera aqui até o commit de quem travou. Tudo o que
// depende do estado do workflow (rascunho, última versão) é lido num comando
// seguinte, cujo snapshot já inclui o que foi confirmado durante a espera. Se o
// rascunho ou o número viessem neste mesmo comando, seriam os de antes da espera.
// O `archived_at` pode vir aqui: no READ COMMITTED, o FOR UPDATE relê a linha
// travada depois da espera e devolve a versão confirmada dela.
//
// O filtro por organização faz parte da trava: um workflow de outra organização não
// é encontrado e não fica travado. Sem linha, a operação devolve
// `workflow_not_found`, igual para ID inexistente e alheio, para não revelar que o
// ID existe em outra organização (ENG-P22, ADR 0005).
export async function lockWorkflow(
	tx: Transaction,
	organizationId: string,
	workflowId: string,
): Promise<LockedWorkflow | undefined> {
	const [row] = await tx
		.select({ archivedAt: workflows.archivedAt })
		.from(workflows)
		.where(
			and(
				eq(workflows.id, workflowId),
				eq(workflows.organizationId, organizationId),
			),
		)
		.for("update");
	return row && { organizationId, workflowId, archivedAt: row.archivedAt };
}
