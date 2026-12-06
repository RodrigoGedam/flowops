// Trava do workflow e transação comuns à publicação, ao arquivamento e ao seed
// (ENG-P15 e ENG-P21).
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { reportConnectionError, type DatabaseConnection } from "../client.js";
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
//
// A conexão é pega do pool aqui, e não pelo db.transaction do Drizzle, por três
// motivos (Drizzle 0.45.4 e pg-pool 3.14.0):
// - o Drizzle roda o BEGIN fora do try: se ele falhar, a conexão nunca volta ao pool;
// - enquanto a conexão está emprestada, o pool tira dela o listener de "error". Se o
//   banco cair nesse meio-tempo, o pg emite "error" sem ninguém ouvindo, e o Node
//   trata isso como exceção não capturada, que derruba o processo;
// - se o ROLLBACK também falhar, o Drizzle lança o erro do ROLLBACK no lugar do
//   erro original, que é o que explica a falha.
export async function inReadCommitted<T>(
	db: Database,
	run: (tx: Transaction) => Promise<T>,
): Promise<T> {
	const client = await db.$client.connect();
	// O mesmo aviso do pool: só o código do erro, nunca a mensagem nem o objeto.
	client.on("error", reportConnectionError);
	let failed = false;
	try {
		let runFailed = false;
		let runError: unknown;
		try {
			// Um Drizzle sobre esta conexão só: a transação dele roda nela, sem pegar
			// outra do pool.
			return await drizzle({ client }).transaction(
				async (tx) => {
					try {
						return await run(tx);
					} catch (error) {
						runFailed = true;
						runError = error;
						throw error;
					}
				},
				{ isolationLevel: "read committed" },
			);
		} catch (error) {
			failed = true;
			// Falhou dentro da operação: vale o erro dela, mesmo que o ROLLBACK
			// também tenha falhado. Falhou no BEGIN ou no COMMIT: vale o erro deles.
			throw runFailed ? runError : error;
		}
	} finally {
		// Uma exceção pode ter deixado a conexão num estado desconhecido (caída, ou
		// no meio de uma transação): release(true) a descarta. Uma recusa esperada
		// volta como valor, e a conexão volta ao pool. O release recoloca, de forma
		// síncrona, o listener do pool antes de o nosso sair: a conexão nunca fica
		// sem listener, e uma conexão reaproveitada não acumula os nossos.
		client.release(failed);
		client.removeListener("error", reportConnectionError);
	}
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
