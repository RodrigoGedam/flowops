// Campos de um erro que podem ir para o log. A mensagem, a causa e as propriedades
// extras ficam de fora: elas podem repetir dados da requisição, SQL ou segredos.
// Sobram a classe do erro, um código conferido e as linhas "at ..." da stack
// (a primeira linha da stack é a mensagem, e uma mensagem com várias linhas
// também ocuparia as seguintes; por isso só as linhas de chamada são mantidas).
export interface SafeError {
	type: string;
	code?: string;
	stack?: string;
}

// Códigos de sistema e de bibliotecas (ECONNRESET, FST_ERR_BAD_URL...). Qualquer
// outra forma pode ser texto livre e é descartada.
const SAFE_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

export function safeErrorFields(error: unknown): SafeError {
	if (!(error instanceof Error)) {
		return { type: typeof error };
	}
	const result: SafeError = { type: error.constructor.name || error.name };
	const code = (error as { code?: unknown }).code;
	if (typeof code === "string" && SAFE_CODE.test(code)) {
		result.code = code;
	}
	const frames = (error.stack ?? "")
		.split("\n")
		.filter((line) => /^\s+at /.test(line));
	if (frames.length > 0) {
		result.stack = frames.join("\n");
	}
	return result;
}
