import { ProjectError } from "./errors.js";

// Os demais parâmetros ficam de fora porque vários (host, port, user, password)
// têm, no driver, prioridade sobre o que está escrito antes do caminho.
const ALLOWED_PARAMETERS: ReadonlySet<string> = new Set([
	"sslmode",
	"application_name",
]);

// Mesma condição do pg-connection-string: com espaço ou "%" solto, ele recodifica
// a URL inteira, e um "%41" no host passa a ser lido literalmente.
const DRIVER_REENCODES = / |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i;

// Inclui os caracteres de controle: o URL do Node os descarta nas pontas, o que
// faria a conferência olhar um texto diferente do que o driver recebe.
function isBlank(character: string): boolean {
	return character <= " " || character.trim() === "";
}

function invalid(reason: string): ProjectError {
	return new ProjectError(`DATABASE_URL inválida: ${reason}`);
}

// Confere a DATABASE_URL antes de conectar. Sem isso, o driver completa o que falta
// com padrões (outro host ou outro banco) em vez de avisar.
// Devolve o próprio texto conferido, que é o que o driver deve receber.
// Nenhuma mensagem repete o valor, que carrega a senha.
export function parseDatabaseUrl(value: string | undefined): string {
	if (!value) {
		throw new ProjectError(
			"DATABASE_URL não definida. Copie .env.example para .env ou exporte a variável.",
		);
	}
	if (isBlank(value.charAt(0)) || isBlank(value.charAt(value.length - 1))) {
		throw invalid("há espaço em branco no início ou no fim.");
	}
	// canParse evita o erro do construtor, que guarda o texto recebido.
	if (!URL.canParse(value)) {
		throw invalid("o valor não é uma URL.");
	}
	const url = new URL(value);
	if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
		throw invalid("use o esquema postgres:// ou postgresql://.");
	}
	// Host, porta, usuário e senha vêm só da parte antes do caminho.
	const parameters = [...url.searchParams.keys()];
	if (parameters.some((name) => !ALLOWED_PARAMETERS.has(name))) {
		throw invalid(
			"só os parâmetros sslmode e application_name são aceitos.",
		);
	}
	if (!url.hostname) {
		throw invalid("falta o host.");
	}
	// Um host que começa com "/" vira caminho de socket no driver.
	let host: string;
	try {
		host = decodeURIComponent(url.hostname);
	} catch {
		throw invalid("o host está mal codificado.");
	}
	const readLiterally =
		DRIVER_REENCODES.test(value) && url.hostname.includes("%");
	if (host.startsWith("/") || host.includes("%") || readLiterally) {
		throw invalid("o host não pode começar com / nem conter %.");
	}
	// O nome do banco é o caminho da URL, depois da barra.
	if (url.pathname.length <= 1) {
		throw invalid("falta o nome do banco.");
	}
	return value;
}
