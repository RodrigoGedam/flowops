import { DatabaseError } from "pg";

// Erro com mensagem escrita pelo projeto: não repete texto do driver, do servidor
// nem da configuração e, por isso, pode ser impresso.
export class ProjectError extends Error {
	override name = "ProjectError";
}

// Erro enviado pelo servidor: só passa o formato de um SQLSTATE.
const SQLSTATE = /^[0-9A-Z]{5}$/;

// Erro local de rede: só passam estes códigos.
const NETWORK_CODES: ReadonlySet<string> = new Set([
	"ECONNREFUSED",
	"ENOTFOUND",
	"ETIMEDOUT",
	"ECONNRESET",
	"EHOSTUNREACH",
	"EACCES",
]);

// Devolve o primeiro código da cadeia de causas (o Drizzle embrulha o erro do
// driver). Um código é texto de fora: o que não estiver na lista vira
// "desconhecido", para nunca imprimir o que veio do servidor ou de uma biblioteca.
export function safeErrorCode(error: unknown): string | undefined {
	let current = error;
	// O limite evita um laço sem fim se duas causas apontarem uma para a outra.
	for (let depth = 0; depth < 10 && current instanceof Error; depth++) {
		if ("code" in current && current.code !== undefined) {
			const code = current.code;
			// A origem decide a regra: o servidor não pode se passar por erro de rede.
			const allowed =
				typeof code === "string" &&
				(current instanceof DatabaseError
					? SQLSTATE.test(code)
					: NETWORK_CODES.has(code));
			return allowed ? code : "desconhecido";
		}
		current = current.cause;
	}
	return undefined;
}
