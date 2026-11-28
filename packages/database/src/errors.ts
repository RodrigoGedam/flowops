// Erro com mensagem escrita pelo projeto: não repete texto do driver, do servidor
// nem da configuração e, por isso, pode ser impresso.
export class ProjectError extends Error {
	override name = "ProjectError";
}

// SQLSTATE (5 caracteres, do PostgreSQL) ou errno do sistema (ex.: ECONNREFUSED).
const ERROR_CODE = /^(?:[0-9A-Z]{5}|E[A-Z]+)$/;

// Procura um código na cadeia de causas, porque o Drizzle embrulha o erro do driver.
// Só um valor com esse formato sai daqui; qualquer outro texto fica de fora.
export function safeErrorCode(error: unknown): string | undefined {
	let current = error;
	// O limite evita um laço sem fim se duas causas apontarem uma para a outra.
	for (let depth = 0; depth < 10 && current instanceof Error; depth++) {
		if (
			"code" in current &&
			typeof current.code === "string" &&
			ERROR_CODE.test(current.code)
		) {
			return current.code;
		}
		current = current.cause;
	}
	return undefined;
}
