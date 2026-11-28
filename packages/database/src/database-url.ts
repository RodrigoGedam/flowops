import { ProjectError } from "./errors.js";

// Confere a DATABASE_URL antes de conectar. Sem isso, o driver completa o que falta
// com padrões (outro host ou outro banco) em vez de avisar.
// Nenhuma mensagem repete o valor, que carrega a senha.
export function parseDatabaseUrl(value: string | undefined): string {
	if (!value) {
		throw new ProjectError(
			"DATABASE_URL não definida. Copie .env.example para .env ou exporte a variável.",
		);
	}
	// canParse evita o erro do construtor, que guarda o texto recebido.
	if (!URL.canParse(value)) {
		throw new ProjectError("DATABASE_URL inválida: o valor não é uma URL.");
	}
	const url = new URL(value);
	if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
		throw new ProjectError(
			"DATABASE_URL inválida: use o esquema postgres:// ou postgresql://.",
		);
	}
	// O driver dá prioridade a "?host=" sobre o host escrito antes do caminho: a
	// conexão iria para um servidor diferente do que a URL aparenta.
	if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
		throw new ProjectError(
			"DATABASE_URL inválida: os parâmetros host e hostaddr não são aceitos.",
		);
	}
	if (!url.hostname) {
		throw new ProjectError("DATABASE_URL inválida: falta o host.");
	}
	// O nome do banco é o caminho da URL, depois da barra.
	if (url.pathname.length <= 1) {
		throw new ProjectError("DATABASE_URL inválida: falta o nome do banco.");
	}
	return value;
}
