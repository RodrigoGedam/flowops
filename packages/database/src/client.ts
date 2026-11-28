import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function createDatabase(connectionString: string) {
	// O pool reaproveita conexões. Quem o cria precisa chamar close() para o processo terminar.
	const pool = new Pool({ connectionString });
	return {
		db: drizzle({ client: pool }),
		pool,
		close: () => pool.end(),
	};
}

export type DatabaseConnection = ReturnType<typeof createDatabase>;
