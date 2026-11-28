import { createDatabase } from "./client.js";
import { parseDatabaseUrl } from "./database-url.js";
import { ProjectError, safeErrorCode } from "./errors.js";
import {
	applyMigrations,
	migrationsFolder,
	type MigrationStage,
} from "./migrate.js";

let stage: MigrationStage | "configuração" = "configuração";

// Mensagens do driver e do servidor podem repetir dados da conexão ou o SQL: nunca
// são impressas. Saem a etapa, um código conferido e o texto escrito pelo projeto.
function describe(error: unknown): string {
	const code = safeErrorCode(error);
	const where = code ? `etapa: ${stage}, código: ${code}` : `etapa: ${stage}`;
	const detail = error instanceof ProjectError ? `: ${error.message}` : "";
	return `Falha ao aplicar as migrations (${where})${detail}`;
}

async function main(): Promise<void> {
	const database = createDatabase(parseDatabaseUrl(process.env.DATABASE_URL));
	try {
		await applyMigrations(database.pool, migrationsFolder, (next) => {
			stage = next;
		});
	} finally {
		await database.close();
	}
	console.log("Migrations aplicadas.");
}

try {
	await main();
} catch (error) {
	console.error(describe(error));
	process.exitCode = 1;
}
