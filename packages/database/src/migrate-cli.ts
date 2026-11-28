import { createDatabase } from "./client.js";
import { applyMigrations } from "./migrate.js";

// A URL carrega a senha: nenhuma mensagem daqui a imprime, nem o objeto de erro inteiro.
function describe(error: unknown): string {
	let cause = error;
	// O Drizzle embrulha o erro do driver; a causa mais interna diz o que houve.
	while (cause instanceof Error && cause.cause instanceof Error) {
		cause = cause.cause;
	}
	if (!(cause instanceof Error)) {
		return "erro desconhecido";
	}
	// Alguns erros de conexão vêm sem mensagem; o código (ex.: ECONNREFUSED) os identifica.
	const code = "code" in cause ? `${String(cause.code)} ` : "";
	return `${code}${cause.message}`.trim();
}

async function main(): Promise<void> {
	const connectionString = process.env.DATABASE_URL;
	// Sem esta checagem, o driver tentaria um banco padrão que ninguém escolheu.
	if (!connectionString) {
		throw new Error(
			"DATABASE_URL não definida. Copie .env.example para .env ou exporte a variável.",
		);
	}
	const database = createDatabase(connectionString);
	try {
		await applyMigrations(database.db);
	} finally {
		await database.close();
	}
	console.log("Migrations aplicadas.");
}

try {
	await main();
} catch (error) {
	console.error(`Falha ao aplicar as migrations: ${describe(error)}`);
	process.exitCode = 1;
}
