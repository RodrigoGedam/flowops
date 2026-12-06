import { createHash } from "node:crypto";
import { cp, lstat, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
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

// Diz em que o registro do banco difere da migration da mesma posição.
function difference(
	row: AppliedMigration,
	expected: MigrationMeta | undefined,
): "a data" | "o hash" | undefined {
	// created_at é bigint, que o driver entrega como texto.
	if (row.created_at !== String(expected?.folderMillis)) {
		return "a data";
	}
	return row.hash === expected?.hash ? undefined : "o hash";
}

// Nome simples de arquivo: letras, números, "_", "-" e ".", sem começar por ponto
// nem conter "..". Barra, contrabarra, ":" (unidade do Windows) e caminho absoluto
// ficam de fora por não estarem na lista.
const SIMPLE_TAG = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;

// O Drizzle monta o caminho do SQL como "<pasta>/<tag>.sql" sem conferir a tag.
// Uma tag editada à mão ("../x") faria o migrator ler, e o banco executar, um
// arquivo de fora da cópia validada. Aqui cada tag é conferida antes dele.
// As mensagens citam só a posição, nunca o texto da tag.
async function assertJournalTagsInside(copy: string): Promise<void> {
	// A cópia não segue links (cp com dereference: false), e um link, no journal
	// ou num SQL, levaria a leitura para fora da pasta validada.
	const journalFile = await lstat(join(copy, "meta", "_journal.json")).catch(
		() => undefined,
	);
	if (!journalFile?.isFile()) {
		throw new ProjectError(
			"o journal das migrations não é um arquivo comum.",
		);
	}
	let journal: unknown;
	try {
		journal = JSON.parse(
			await readFile(join(copy, "meta", "_journal.json"), "utf8"),
		);
	} catch {
		throw new ProjectError("o journal das migrations não pôde ser lido.");
	}
	const entries =
		typeof journal === "object" && journal !== null && "entries" in journal
			? journal.entries
			: undefined;
	if (!Array.isArray(entries)) {
		throw new ProjectError("o journal das migrations não tem entradas.");
	}
	for (const [index, entry] of (entries as unknown[]).entries()) {
		const tag =
			typeof entry === "object" && entry !== null && "tag" in entry
				? entry.tag
				: undefined;
		if (
			typeof tag !== "string" ||
			!SIMPLE_TAG.test(tag) ||
			tag.includes("..")
		) {
			throw new ProjectError(
				`a tag da entrada ${index + 1} do journal não é um nome simples de arquivo.`,
			);
		}
		// lstat não segue link: precisa ser um arquivo comum dentro da cópia.
		const file = await lstat(join(copy, `${tag}.sql`)).catch(
			() => undefined,
		);
		if (!file?.isFile()) {
			throw new ProjectError(
				`o SQL da entrada ${index + 1} do journal não é um arquivo comum da pasta de migrations.`,
			);
		}
	}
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
		const differs = difference(row, journal[index]);
		if (differs) {
			throw new ProjectError(
				`histórico divergente: ${differs} da migration na posição ${index + 1} difere do journal.`,
			);
		}
	}
}

// Depois de migrar, o banco tem de registrar exatamente o que foi validado.
async function assertAppliedMatches(
	client: PoolClient,
	journal: MigrationMeta[],
): Promise<void> {
	const applied = await readAppliedHistory(client);
	if (
		applied.length !== journal.length ||
		applied.some((row, index) => difference(row, journal[index]))
	) {
		throw new ProjectError(
			"histórico divergente após a migração: o banco não confere com as migrations validadas. O banco já pode ter sido alterado; revise antes de continuar.",
		);
	}
}

// Um link simbólico (ou junção do Windows), em qualquer nível, levaria a leitura
// para fora da pasta validada: o journal, um SQL ou a pasta meta/ poderiam ser de
// outro lugar e mudar depois da validação. Por isso nenhum é aceito, nem na
// origem nem na cópia. A mensagem não cita nomes.
async function assertNoLinks(folder: string): Promise<void> {
	const root = await lstat(folder).catch(() => undefined);
	const entries = await readdir(folder, {
		recursive: true,
		withFileTypes: true,
	}).catch(() => undefined);
	// Dirent vem de lstat: um link aparece como link, e o destino não é seguido.
	if (
		!root ||
		root.isSymbolicLink() ||
		!entries ||
		entries.some((entry) => entry.isSymbolicLink())
	) {
		throw new ProjectError(
			"a pasta de migrations não pode ser, nem conter, um link simbólico.",
		);
	}
}

// Nome e conteúdo de cada arquivo da pasta, num texto que dá para comparar.
// Um link entra como "link" e o destino dele não é lido: link é divergência.
async function fingerprint(folder: string): Promise<string> {
	const entries = await readdir(folder, {
		recursive: true,
		withFileTypes: true,
	});
	const files = entries
		.filter((entry) => !entry.isDirectory())
		.map((entry) => ({
			file: relative(folder, join(entry.parentPath, entry.name)),
			link: entry.isSymbolicLink(),
		}))
		.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
	const hashes = await Promise.all(
		files.map(async ({ file, link }) => {
			if (link) {
				return [file, "link"];
			}
			const content = await readFile(join(folder, file));
			return [file, createHash("sha256").update(content).digest("hex")];
		}),
	);
	return JSON.stringify(hashes);
}

// Só um diagnóstico: o banco recebeu a cópia validada, mas alguém mexeu nos
// arquivos durante a execução, e a próxima já não veria o mesmo conteúdo.
async function assertFolderUnchanged(
	copy: string,
	folder: string,
): Promise<void> {
	// Um arquivo que some durante a leitura também é uma mudança.
	const current = await fingerprint(folder).catch(() => undefined);
	if (current !== (await fingerprint(copy))) {
		throw new ProjectError(
			"os arquivos mudaram durante a execução. Só a versão validada pode ter sido aplicada; revise as migrations antes de continuar.",
		);
	}
}

// Cópia privada (mkdtemp cria uma pasta nova, de nome imprevisível): o que for
// validado é exatamente o que o Drizzle vai ler, mesmo que a original mude.
async function withPrivateCopy(
	folder: string,
	work: (copy: string) => Promise<void>,
): Promise<void> {
	const copy = await mkdtemp(join(tmpdir(), "flowops-applied-"));
	try {
		// Antes da cópia, para não copiar o que aponta para fora; e de novo na cópia.
		await assertNoLinks(folder);
		await cp(folder, copy, { recursive: true, dereference: false });
		await assertNoLinks(copy);
		await work(copy);
	} finally {
		try {
			await rm(copy, { recursive: true, force: true, maxRetries: 3 });
		} catch {
			// Não esconde o resultado da migração; a sobra contém só as migrations.
			console.error("database: a cópia temporária não foi removida");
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
		// As migrations criam tabelas sem schema, mas as FKs apontam para `public`. Com o
		// padrão `"$user", public`, um schema com o nome do papel receberia as tabelas e a
		// FK falharia. Com só `public` no caminho, ele é o schema de criação. O `pg_catalog`
		// fica de fora de propósito: o PostgreSQL o consulta primeiro quando não está na
		// lista, então uma `public.now()` não sombreia a função nativa nos defaults. Listar
		// `public, pg_catalog` faria o contrário, pois a ordem escrita vale.
		await client.query("set search_path to public");
		onStage("validação do histórico");
		// A cópia só é feita com a trava na mão: durante a espera os arquivos
		// podem mudar.
		await withPrivateCopy(folder, async (copy) => {
			await assertJournalTagsInside(copy);
			const journal = readMigrationFiles({ migrationsFolder: copy });
			await assertValidHistory(client, journal);
			onStage("aplicação");
			await migrate(drizzle({ client }), { migrationsFolder: copy });
			await assertAppliedMatches(client, journal);
			await assertFolderUnchanged(copy, folder);
		});
	} finally {
		let broken = false;
		try {
			// A conexão volta ao pool: devolve o caminho de busca ao padrão do servidor.
			await client.query("reset search_path");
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
