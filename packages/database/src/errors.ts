import { DatabaseError } from "pg";

// Erro com mensagem escrita pelo projeto: não repete texto do driver, do servidor
// nem da configuração e, por isso, pode ser impresso.
export class ProjectError extends Error {
	override name = "ProjectError";
}

// Erro enviado pelo servidor: só passam os SQLSTATE desta lista. O formato de 5
// caracteres não basta, porque um servidor (ou quem esteja no caminho) pode
// inventar um código válido no formato e levar texto dele para o diagnóstico.
// Códigos do apêndice A da documentação do PostgreSQL, os que este projeto
// espera ver ao conectar, migrar e operar, e os códigos próprios do projeto.
// Para incluir outro, acrescente aqui.
const KNOWN_SQLSTATES: ReadonlySet<string> = new Set([
	// Classe 08: conexão.
	"08000",
	"08001",
	"08003",
	"08004",
	"08006",
	"08P01",
	// Classe 22: dado inválido.
	"22P02",
	// Classe 23: violação de restrição.
	"23502",
	"23503",
	"23505",
	"23514",
	// Classe 25 e 28: transação e autenticação.
	"25P02",
	"28000",
	"28P01",
	// Classe 3D e 3F: banco e schema inexistentes.
	"3D000",
	"3F000",
	// Classe 40: transação desfeita.
	"40001",
	"40P01",
	// Classe 42: SQL ou objeto inválido, permissão negada.
	"42501",
	"42601",
	"42703",
	"42710",
	"42P01",
	"42P06",
	"42P07",
	// Classes 53, 55 e 57: recursos e estado do servidor.
	"53300",
	"55P03",
	"57014",
	"57P01",
	"57P02",
	"57P03",
	// Classe IM: própria do projeto, recusa de alterar ou apagar uma versão publicada
	// (trigger da migration 0002, ENG-P02).
	"IM001",
]);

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
					? KNOWN_SQLSTATES.has(code)
					: NETWORK_CODES.has(code));
			return allowed ? code : "desconhecido";
		}
		current = current.cause;
	}
	return undefined;
}
