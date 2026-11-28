import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { DatabaseConnection } from "./client.js";

// O SQL fica fora de dist/. "../migrations" vale tanto a partir de src/ (testes)
// quanto do JavaScript emitido em dist/, e não depende da pasta de onde se roda.
export const migrationsFolder = fileURLToPath(
	new URL("../migrations", import.meta.url),
);

// Um só caminho para o db:migrate e para os testes. O migrator anota no banco o que
// já aplicou, então rodar de novo não repete migrations.
export async function applyMigrations(
	db: DatabaseConnection["db"],
): Promise<void> {
	await migrate(db, { migrationsFolder });
}
