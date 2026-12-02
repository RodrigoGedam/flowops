import { randomBytes } from "node:crypto";
import {
	assertNoDriverEnvironment,
	createDatabase,
	type DatabaseConnection,
} from "../client.js";
import { applyMigrations } from "../migrate.js";
import { closeWithin } from "./close-within.js";
import {
	LOOPBACK_HOST,
	LoopbackPostgreSqlContainer,
} from "./loopback-postgres-container.js";
import { POSTGRES_IMAGE } from "./postgres-image.js";

export type TestDatabase = Pick<DatabaseConnection, "db" | "pool"> & {
	connectionString: string;
	containerId: string;
	stop: () => Promise<void>;
};

export async function startTestDatabase(): Promise<TestDatabase> {
	// Antes de subir o contêiner: se o ambiente tem PG*, o pool recusaria depois
	// e o contêiner já teria sido criado à toa.
	assertNoDriverEnvironment();
	// Contêiner descartável: o teste parte de um banco vazio e o apaga no fim.
	// Nada gravado vaza para outro arquivo de teste nem para o banco de desenvolvimento.
	const container = await new LoopbackPostgreSqlContainer(POSTGRES_IMAGE)
		// Senha nova a cada contêiner: não há credencial fixa para adivinhar.
		.withPassword(randomBytes(24).toString("hex"))
		.start();
	// "localhost" pode apontar para IPv6, onde a porta não foi publicada.
	const url = new URL(container.getConnectionUri());
	url.hostname = LOOPBACK_HOST;
	const connectionString = url.toString();
	// Qualquer falha daqui até o fim da preparação remove o contêiner.
	let database: DatabaseConnection;
	try {
		database = createDatabase(connectionString);
	} catch (error) {
		await container.stop();
		throw error;
	}
	const stop = async () => {
		// As conexões fecham antes: derrubar o servidor com elas abertas gera erros.
		// O contêiner para mesmo que o pool falhe ou não encerre no prazo.
		try {
			await closeWithin(database.close);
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
	return {
		db: database.db,
		pool: database.pool,
		connectionString,
		containerId: container.getId(),
		stop,
	};
}
