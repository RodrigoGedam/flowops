import { fileURLToPath } from "node:url";
import { readMigrationFiles, type MigrationMeta } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { PoolClient } from "pg";
import { reportConnectionError, type DatabaseConnection } from "./client.js";
import { ProjectError } from "./errors.js";

// O SQL fica fora de dist/. "../migrations" vale tanto a partir de src/ (testes)
// quanto do JavaScript emitido em dist/, e não depende da pasta de onde se roda.
export const migrationsFolder = fileURLToPath(
	new URL("../migrations", import.meta.url),
);

// Chave do "advisory lock" das migrations: um número arbitrário e constante do
// FlowOps. O PostgreSQL só o usa como nome da trava, que vale por banco; nenhum
// outro uso de advisory lock no mesmo banco pode repetir este número.
export const MIGRATION_LOCK_KEY = 4_702_811_014;

export type MigrationStage = "conexão" | "validação do histórico" | "aplicação";

type AppliedMigration = { hash: string; created_at: string | null };

// A ordem do id é a ordem em que as migrations foram aplicadas.
async function readAppliedHistory(
	client: PoolClient,
): Promise<AppliedMigration[]> {
	// Num banco vazio a tabela de controle ainda não existe.
	const table = await client.query<{ present: boolean }>(
		"select to_regclass('drizzle.__drizzle_migrations') is not null as present",
	);
	if (!table.rows[0]?.present) {
		return [];
	}
	const applied = await client.query<AppliedMigration>(
		"select hash, created_at from drizzle.__drizzle_migrations order by id",
	);
	return applied.rows;
}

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
			throw new ProjectError(
				`journal fora de ordem: a entrada ${index + 1} não é mais nova que a anterior.`,
			);
		}
		previous = migration.folderMillis;
	}

	const applied = await readAppliedHistory(client);
	if (applied.length > journal.length) {
		throw new ProjectError(
			`histórico divergente: o banco tem ${applied.length} migrations aplicadas e o journal só ${journal.length}.`,
		);
	}
	for (const [index, row] of applied.entries()) {
		const expected = journal[index];
		// created_at é bigint, que o driver entrega como texto.
		if (row.created_at !== String(expected?.folderMillis)) {
			throw new ProjectError(
				`histórico divergente: a data da migration na posição ${index + 1} difere do journal.`,
			);
		}
		if (row.hash !== expected?.hash) {
			throw new ProjectError(
				`histórico divergente: o hash da migration na posição ${index + 1} difere do journal.`,
			);
		}
	}
}

// O Drizzle relê os arquivos por conta própria. Se um deles mudar durante a
// execução, o banco pode receber um SQL diferente do validado, ou o disco deixar
// de descrever o banco. A migração já foi gravada: isto avisa, não desfaz.
async function assertAppliedMatchesFiles(
	client: PoolClient,
	validated: MigrationMeta[],
	folder: string,
): Promise<void> {
	const applied = await readAppliedHistory(client);
	const onDisk = readMigrationFiles({ migrationsFolder: folder });
	for (const files of [validated, onDisk]) {
		if (
			applied.length !== files.length ||
			applied.some((row, index) => row.hash !== files[index]?.hash)
		) {
			throw new ProjectError(
				"histórico divergente após a migração: os arquivos mudaram durante a execução. O banco já pode ter sido alterado; revise as migrations antes de continuar.",
			);
		}
	}
}

// Um só caminho para o db:migrate e para os testes. O migrator anota no banco o que
// já aplicou, então rodar de novo não repete migrations.
export async function applyMigrations(
	pool: DatabaseConnection["pool"],
	folder: string = migrationsFolder,
	// Avisa em que ponto está, para um erro dizer onde aconteceu.
	onStage: (stage: MigrationStage) => void = () => {},
): Promise<void> {
	onStage("conexão");
	// A trava pertence a uma conexão. Usamos a mesma para travar, validar e migrar:
	// se ela cair, a trava some e a migração também para.
	const client = await pool.connect();
	client.on("error", reportConnectionError);
	try {
		// Duas execuções ao mesmo tempo entram em fila: a segunda espera aqui e,
		// quando passa, já enxerga o histórico gravado pela primeira.
		await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
		onStage("validação do histórico");
		// Os arquivos só são lidos com a trava na mão: durante a espera podem mudar.
		const journal = readMigrationFiles({ migrationsFolder: folder });
		await assertValidHistory(client, journal);
		onStage("aplicação");
		await migrate(drizzle({ client }), { migrationsFolder: folder });
		await assertAppliedMatchesFiles(client, journal, folder);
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
