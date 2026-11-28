import { fileURLToPath } from "node:url";
import { readMigrationFiles, type MigrationMeta } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { PoolClient } from "pg";
import { reportConnectionError, type DatabaseConnection } from "./client.js";

// O SQL fica fora de dist/. "../migrations" vale tanto a partir de src/ (testes)
// quanto do JavaScript emitido em dist/, e não depende da pasta de onde se roda.
export const migrationsFolder = fileURLToPath(
	new URL("../migrations", import.meta.url),
);

// Chave do "advisory lock" das migrations: um número arbitrário e constante do
// FlowOps. O PostgreSQL só o usa como nome da trava, que vale por banco; nenhum
// outro uso de advisory lock no mesmo banco pode repetir este número.
export const MIGRATION_LOCK_KEY = 4_702_811_014;

// O migrator do Drizzle só olha a data da última migration aplicada: ele pularia
// uma migration antiga que chegasse depois e não notaria que um SQL já aplicado
// mudou. Por isso o histórico precisa ser exatamente o começo do journal.
async function assertValidHistory(
	client: PoolClient,
	journal: MigrationMeta[],
): Promise<void> {
	let previous = -Infinity;
	for (const [index, migration] of journal.entries()) {
		if (!(migration.folderMillis > previous)) {
			throw new Error(
				`journal fora de ordem: a entrada ${index + 1} não é mais nova que a anterior.`,
			);
		}
		previous = migration.folderMillis;
	}

	// Num banco vazio a tabela de controle ainda não existe.
	const table = await client.query<{ present: boolean }>(
		"select to_regclass('drizzle.__drizzle_migrations') is not null as present",
	);
	if (!table.rows[0]?.present) {
		return;
	}
	// A ordem do id é a ordem em que as migrations foram aplicadas.
	const applied = await client.query<{
		hash: string;
		created_at: string | null;
	}>("select hash, created_at from drizzle.__drizzle_migrations order by id");
	if (applied.rows.length > journal.length) {
		throw new Error(
			`histórico divergente: o banco tem ${applied.rows.length} migrations aplicadas e o journal só ${journal.length}.`,
		);
	}
	for (const [index, row] of applied.rows.entries()) {
		const expected = journal[index];
		// created_at é bigint, que o driver entrega como texto.
		if (row.created_at !== String(expected?.folderMillis)) {
			throw new Error(
				`histórico divergente: a data da migration na posição ${index + 1} difere do journal.`,
			);
		}
		if (row.hash !== expected?.hash) {
			throw new Error(
				`histórico divergente: o hash da migration na posição ${index + 1} difere do journal.`,
			);
		}
	}
}

// Um só caminho para o db:migrate e para os testes. O migrator anota no banco o que
// já aplicou, então rodar de novo não repete migrations.
export async function applyMigrations(
	pool: DatabaseConnection["pool"],
	folder: string = migrationsFolder,
): Promise<void> {
	const journal = readMigrationFiles({ migrationsFolder: folder });
	// A trava pertence a uma conexão. Usamos a mesma para travar, validar e migrar:
	// se ela cair, a trava some e a migração também para.
	const client = await pool.connect();
	client.on("error", reportConnectionError);
	try {
		// Duas execuções ao mesmo tempo entram em fila: a segunda espera aqui e,
		// quando passa, já enxerga o histórico gravado pela primeira.
		await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
		await assertValidHistory(client, journal);
		await migrate(drizzle({ client }), { migrationsFolder: folder });
	} finally {
		let broken = false;
		try {
			await client.query("select pg_advisory_unlock($1)", [
				MIGRATION_LOCK_KEY,
			]);
		} catch {
			// Não esconde o erro original. Descartar a conexão também libera a trava.
			broken = true;
		}
		client.off("error", reportConnectionError);
		client.release(broken);
	}
}
