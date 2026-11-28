// Confere a DATABASE_URL antes de conectar. Sem isso, o driver completa o que falta
// com padrões (outro host ou outro banco) em vez de avisar.
// Nenhuma mensagem repete o valor, que carrega a senha.
export function parseDatabaseUrl(value: string | undefined): string {
	if (!value) {
		throw new Error(
			"DATABASE_URL não definida. Copie .env.example para .env ou exporte a variável.",
		);
	}
	// canParse evita o erro do construtor, que guarda o texto recebido.
	if (!URL.canParse(value)) {
		throw new Error("DATABASE_URL inválida: o valor não é uma URL.");
	}
	const url = new URL(value);
	if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
		throw new Error(
			"DATABASE_URL inválida: use o esquema postgres:// ou postgresql://.",
		);
	}
	if (!url.hostname) {
		throw new Error("DATABASE_URL inválida: falta o host.");
	}
	// O nome do banco é o caminho da URL, depois da barra.
	if (url.pathname.length <= 1) {
		throw new Error("DATABASE_URL inválida: falta o nome do banco.");
	}
	return value;
}
