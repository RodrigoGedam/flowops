import { isIP } from "node:net";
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

// Valores aceitos em sslmode. "verify-ca", "allow" e "no-verify" ficam de fora: o
// driver os trata de forma diferente da libpq (ou sem verificar o servidor).
const SSL_MODES: ReadonlySet<string> = new Set([
	"disable",
	"prefer",
	"require",
	"verify-full",
]);

// Só nestes hosts a conexão pode dispensar a verificação do certificado.
const LOCAL_HOSTS: ReadonlySet<string> = new Set([
	"localhost",
	"127.0.0.1",
	"[::1]",
]);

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
// Devolve o próprio texto conferido. O driver não o recebe: parseDatabaseConfig monta os campos.
// Nenhuma mensagem repete o valor, que carrega a senha.
export function parseDatabaseUrl(value: string | undefined): string {
	if (!value) {
		throw new ProjectError(
			"DATABASE_URL não definida. Copie .env.example para .env ou exporte a variável.",
		);
	}
	if (isBlank(value.charAt(0)) || isBlank(value.charAt(value.length - 1))) {
		throw invalid(
			"há espaço em branco no início ou no fim. Remova o espaço acidental; para um espaço intencional, escreva %20.",
		);
	}
	// O URL do Node codifica o espaço (e descarta tab e quebra de linha), mas o
	// driver o lê de outro jeito e recodifica a URL inteira: a senha com "%2F"
	// seria decodificada diferente. Por isso o espaço é recusado, em qualquer parte.
	if ([...value].some(isBlank)) {
		throw invalid(
			"há espaço ou caractere de controle no meio; escreva %20 no lugar do espaço.",
		);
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
		host = finalHost(url);
	} catch {
		throw invalid("o host está mal codificado.");
	}
	const readLiterally =
		DRIVER_REENCODES.test(value) && url.hostname.includes("%");
	if (/[/\\%[\]]/.test(host) || readLiterally) {
		throw invalid("o host não pode começar com / nem conter %.");
	}
	if (!url.username) {
		throw invalid("falta o usuário.");
	}
	// Porta omitida vale 5432; uma porta escrita precisa existir.
	if (url.port !== "" && Number(url.port) < 1) {
		throw invalid("a porta deve estar entre 1 e 65535.");
	}
	// O driver recodifica a URL inteira quando há um "%" que não forma "%HH" e,
	// nessa recodificação, o sslmode escrito com letras codificadas (%73slmode)
	// se perde: a conexão abriria sem TLS. Como a conexão é montada a partir dos
	// campos conferidos, isto é uma defesa a mais, e o texto fica sem ambiguidade.
	if (/%(?![0-9a-f]{2})/i.test(value)) {
		throw invalid("todo % precisa formar um escape válido, como %20.");
	}
	const queryNames = url.search
		.slice(1)
		.split("&")
		.map((pair) => pair.split("=")[0] ?? "");
	if (queryNames.some((name) => name.includes("%"))) {
		throw invalid("os nomes dos parâmetros não podem ser codificados.");
	}
	const sslModes = url.searchParams.getAll("sslmode");
	if (sslModes.length > 1) {
		throw invalid("sslmode aparece mais de uma vez.");
	}
	const sslMode = sslModes[0];
	if (sslMode !== undefined && !SSL_MODES.has(sslMode)) {
		throw invalid(
			"sslmode deve ser disable, prefer, require ou verify-full.",
		);
	}
	// Fora da máquina local, a conexão precisa verificar o certificado do servidor.
	if (!LOCAL_HOSTS.has(url.hostname) && sslMode !== "verify-full") {
		throw invalid("para um host que não é local, use sslmode=verify-full.");
	}
	// O nome do banco é o caminho da URL, depois da barra.
	if (url.pathname.length <= 1) {
		throw invalid("falta o nome do banco.");
	}
	return value;
}

// Campos que o driver recebe. Sem "connectionString": o driver reinterpreta o texto
// (recodifica, completa com o ambiente), e aqui cada campo vem já conferido.
export type DatabaseConfig = {
	host: string;
	port: number;
	user: string;
	password: string | (() => string);
	database: string;
	application_name?: string;
	ssl: false | { rejectUnauthorized: true; servername?: string };
};

// O host que o driver recebe. Os colchetes só são tirados de um literal IPv6
// válido; qualquer outro valor é decodificado e depois conferido, e um host que
// decodifica para "[/x]" não vira caminho de socket.
function finalHost(url: URL): string {
	const literal = /^\[([^\]]+)\]$/.exec(url.hostname)?.[1];
	return literal !== undefined && isIP(literal) === 6
		? literal
		: decodeURIComponent(url.hostname);
}

// Monta a configuração do pool a partir da URL conferida.
export function parseDatabaseConfig(value: string | undefined): DatabaseConfig {
	const url = new URL(parseDatabaseUrl(value));
	// Colchetes só existem na URL; o driver quer o endereço IPv6 puro.
	const host = finalHost(url);
	const sslMode = url.searchParams.get("sslmode");
	const applicationName = url.searchParams.get("application_name");
	const user = decodeURIComponent(url.username);
	// Sem senha na URL, o driver consultaria o arquivo pgpass (PGPASSFILE, HOME ou
	// APPDATA). Uma função que devolve "" o impede: com "" direto o driver ainda
	// cairia no pgpass. A conexão só usa o que está na URL.
	const password = url.password ? decodeURIComponent(url.password) : () => "";
	return {
		host,
		port: url.port ? Number(url.port) : 5432,
		user,
		password,
		// pathname começa com "/"; o nome pode ter %HH.
		database: decodeURIComponent(url.pathname.slice(1)),
		...(applicationName ? { application_name: applicationName } : {}),
		// Explícito, para o ambiente (PGSSLMODE, NODE_TLS_REJECT_UNAUTHORIZED) não
		// decidir. Todo modo diferente de disable verifica certificado e nome do
		// servidor, inclusive prefer e require (só aceitos em host local): o driver
		// não volta para texto puro nem aceita certificado inválido. Em um IP o
		// nome de SNI é omitido, como o próprio driver faz.
		ssl:
			sslMode === null || sslMode === "disable"
				? false
				: {
						rejectUnauthorized: true,
						...(isIP(host) === 0 ? { servername: host } : {}),
					},
	};
}
