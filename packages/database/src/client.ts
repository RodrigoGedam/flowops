import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { parseDatabaseConfig } from "./database-url.js";
import { ProjectError, safeErrorCode } from "./errors.js";

// Só o código do erro: a mensagem e o objeto podem trazer dados da conexão (o pg
// anexa a conexão, com a senha, ao erro). Na 1.5 este aviso passa para o logger.
export function reportConnectionError(error: Error): void {
	const code = safeErrorCode(error) ?? "desconhecido";
	console.error(`database: erro de conexão (código: ${code})`);
}

// Variáveis de ambiente que o driver lê quando a configuração não traz o valor.
// Fonte: pg 8.23.1, lib/connection-parameters.js (função val(), que usa "PG" mais o
// nome do campo em maiúsculas, e PGAPPNAME, PGSSLNEGOTIATION e PGCONNECT_TIMEOUT)
// e readSSLConfigFromEnvironment (PGSSLMODE); o pgpass 1.0.5, usado pelo driver,
// lê PGPASSFILE e PGPASS_NO_DEESCAPE. PGHOSTADDR e PGCLIENTENCODING são da
// libpq e o pg 8.23.1 não as lê; ficam na lista por cautela. Ao atualizar o pg,
// confira de novo.
export const DRIVER_ENVIRONMENT_VARIABLES: readonly string[] = [
	"PGHOST",
	"PGHOSTADDR",
	"PGPORT",
	"PGUSER",
	"PGPASSWORD",
	"PGDATABASE",
	"PGOPTIONS",
	"PGSSLMODE",
	"PGSSLNEGOTIATION",
	"PGAPPNAME",
	"PGCLIENTENCODING",
	"PGCLIENT_ENCODING",
	"PGCONNECT_TIMEOUT",
	"PGBINARY",
	"PGREPLICATION",
	// Lidas pelo módulo pgpass, que o driver consulta quando não há senha.
	"PGPASSFILE",
	"PGPASS_NO_DEESCAPE",
];

// O pg não tem como ignorar o ambiente: um valor ausente na URL (senha, porta,
// options...) é completado por estas variáveis, e PGOPTIONS ainda acrescenta
// parâmetros à sessão. Limpar o ambiente seria mutar o processo; por isso a conexão
// é recusada, e a URL validada fica como única fonte. A mensagem cita só os nomes.
export function assertNoDriverEnvironment(
	environment: NodeJS.ProcessEnv = process.env,
): void {
	const present = DRIVER_ENVIRONMENT_VARIABLES.filter(
		(name) => environment[name] !== undefined,
	);
	if (present.length > 0) {
		throw new ProjectError(
			`variáveis de ambiente do driver definidas (${present.join(", ")}). Remova-as: a conexão vem só da DATABASE_URL.`,
		);
	}
}

// Listener permanente de cada conexão do pool. Não faz nada de propósito: numa
// conexão ociosa, o pool já avisa pelo reportConnectionError, e um aviso aqui sairia
// em dobro; numa conexão em uso, a consulta ativa (ou a seguinte) rejeita, e quem
// chamou recebe o erro. Ele só impede que o "error" sem listener derrube o processo.
function ignoreClientError(): void {
	// Intencionalmente vazio (veja acima).
}

export function createDatabase(connectionString: string) {
	assertNoDriverEnvironment();
	// O pool reaproveita conexões. Quem o cria precisa chamar close() para o processo terminar.
	// Confere a URL e a converte em campos; o pool nunca recebe o texto da URL.
	const pool = new Pool(parseDatabaseConfig(connectionString));
	// Uma conexão parada pode cair (ex.: banco reiniciado). Sem este listener, o Node
	// trata o evento "error" como exceção e derruba o processo. O pool descarta a
	// conexão quebrada e abre outra na próxima consulta.
	pool.on("error", reportConnectionError);
	// O pool tira da conexão o próprio listener de "error" enquanto ela está
	// emprestada, e isso acontece antes de entregar a conexão a quem pediu: um "error"
	// nesse intervalo, sem listener, viraria exceção não capturada. O evento "connect"
	// é emitido de forma síncrona para cada conexão nova, antes dessa retirada, e o
	// listener registrado aqui fica na conexão até o fim dela.
	pool.on("connect", (client) => {
		client.on("error", ignoreClientError);
	});
	return {
		db: drizzle({ client: pool }),
		pool,
		close: () => pool.end(),
	};
}

export type DatabaseConnection = ReturnType<typeof createDatabase>;
