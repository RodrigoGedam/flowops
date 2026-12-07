// Trava do workflow e transação comuns à publicação, ao arquivamento, ao seed e ao
// disparo (ENG-P15 e ENG-P21).
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import type { DatabaseConnection } from "../client.js";
import { ProjectError } from "../errors.js";
import { workflows } from "../schema/tables.js";

export type Database = DatabaseConnection["db"];

// Um Drizzle sobre uma conexão só: as consultas da operação rodam todas nela, dentro
// da transação que o inReadCommitted abriu.
function connectionDatabase(client: PoolClient) {
	return drizzle({ client });
}

export type Transaction = ReturnType<typeof connectionDatabase>;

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
// A conexão é pega do pool aqui, e BEGIN, COMMIT e ROLLBACK são enviados por este
// helper, e não pelo db.transaction do Drizzle 0.45.4, porque ele roda o BEGIN fora
// do try (a conexão não voltaria ao pool) e, se o COMMIT ou a operação falham e o
// ROLLBACK também, lança o erro do ROLLBACK no lugar do primeiro. O listener de
// "error" de cada conexão é registrado no createDatabase, ao abri-la.
export async function inReadCommitted<T>(
	db: Database,
	run: (tx: Transaction) => Promise<T>,
): Promise<T> {
	const client = await db.$client.connect();
	let failed = false;
	try {
		await client.query("begin isolation level read committed");
		let result: T;
		try {
			result = await run(connectionDatabase(client));
			const commit = await client.query("commit");
			// Numa transação abortada (um erro de SQL que a operação engoliu), o
			// PostgreSQL responde ao COMMIT com ROLLBACK, sem erro. Nada foi gravado:
			// devolver sucesso seria mentir.
			if (commit.command !== "COMMIT")
				throw new ProjectError(
					"a transação foi desfeita pelo banco no COMMIT.",
				);
		} catch (error) {
			// Solta as travas antes de rejeitar. Se o ROLLBACK também falhar, a falha
			// é ignorada: a conexão será descartada, e o servidor desfaz a transação
			// ao perdê-la. O primeiro erro é o que chega a quem chamou.
			await client.query("rollback").catch(() => undefined);
			throw error;
		}
		return result;
	} catch (error) {
		failed = true;
		throw error;
	} finally {
		// Uma exceção pode ter deixado a conexão num estado desconhecido (caída, ou
		// no meio de uma transação): release(true) a descarta. Uma recusa esperada
		// volta como valor, e a conexão volta ao pool.
		client.release(failed);
	}
}

// Força da trava (ENG-P15). Quem muda o workflow ou cria versão (publicação,
// arquivamento, seed e, na 3.6b, o salvamento do rascunho) usa `update`. O disparo
// e o reprocessamento usam `share`: duas travas FOR SHARE convivem, então disparos do
// mesmo workflow não esperam um pelo outro; mas FOR SHARE e FOR UPDATE se excluem.
// Assim, um disparo espera a publicação ou o arquivamento em curso, e o arquivamento
// espera os disparos em curso confirmarem a execução.
export type WorkflowLockStrength = "update" | "share";

// SELECT ... FOR UPDATE (ou FOR SHARE) na linha do workflow, num comando sozinho. Na
// publicação, no arquivamento e no disparo, é o primeiro comando da transação. O seed
// faz dois INSERT antes dela (a organização e o workflow, com ON CONFLICT DO NOTHING)
// e lê a versão depois dela. Quem chega depois espera aqui até o commit de quem
// travou, se as duas travas se excluem. Tudo o que
// depende do estado do workflow (rascunho, última versão) é lido num comando
// seguinte, cujo snapshot já inclui o que foi confirmado durante a espera. Se o
// rascunho ou o número viessem neste mesmo comando, seriam os de antes da espera.
// O `archived_at` pode vir aqui: no READ COMMITTED, o FOR UPDATE e o FOR SHARE releem
// a linha travada depois da espera e devolvem a versão confirmada dela.
//
// O filtro por organização faz parte da trava: um workflow de outra organização não
// é encontrado e não fica travado. Sem linha, a operação devolve
// `workflow_not_found`, igual para ID inexistente e alheio, para não revelar que o
// ID existe em outra organização (ENG-P22, ADR 0005).
export async function lockWorkflow(
	tx: Transaction,
	organizationId: string,
	workflowId: string,
	strength: WorkflowLockStrength,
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
		.for(strength);
	return row && { organizationId, workflowId, archivedAt: row.archivedAt };
}
