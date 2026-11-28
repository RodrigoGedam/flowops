import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { safeErrorCode } from "./errors.js";

// Só o código do erro: a mensagem e o objeto podem trazer dados da conexão (o pg
// anexa a conexão, com a senha, ao erro). Na 1.5 este aviso passa para o logger.
export function reportConnectionError(error: Error): void {
	const code = safeErrorCode(error) ?? "desconhecido";
	console.error(`database: erro de conexão (código: ${code})`);
}

export function createDatabase(connectionString: string) {
	// O pool reaproveita conexões. Quem o cria precisa chamar close() para o processo terminar.
	const pool = new Pool({ connectionString });
	// Uma conexão parada pode cair (ex.: banco reiniciado). Sem este listener, o Node
	// trata o evento "error" como exceção e derruba o processo. O pool descarta a
	// conexão quebrada e abre outra na próxima consulta.
	pool.on("error", reportConnectionError);
	return {
		db: drizzle({ client: pool }),
		pool,
		close: () => pool.end(),
	};
}

export type DatabaseConnection = ReturnType<typeof createDatabase>;
