import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { createDatabase, type DatabaseConnection } from "../client.js";
import { applyMigrations } from "../migrate.js";
import { POSTGRES_IMAGE } from "./postgres-image.js";

export type TestDatabase = Pick<DatabaseConnection, "db" | "pool"> & {
	connectionString: string;
	stop: () => Promise<void>;
};

export async function startTestDatabase(): Promise<TestDatabase> {
	// Contêiner descartável: o teste parte de um banco vazio e o apaga no fim.
	// Nada gravado vaza para outro arquivo de teste nem para o banco de desenvolvimento.
	const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
	const connectionString = container.getConnectionUri();
	const database = createDatabase(connectionString);
	const stop = async () => {
		// As conexões fecham antes: derrubar o servidor com elas abertas gera erros.
		try {
			await database.close();
		} finally {
			await container.stop();
		}
	};
	try {
		await applyMigrations(database.pool);
	} catch (error) {
		await stop();
		throw error;
	}
	return { db: database.db, pool: database.pool, connectionString, stop };
}
