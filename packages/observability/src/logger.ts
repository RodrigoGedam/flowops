import { pino, type DestinationStream, type Logger } from "pino";

export type { Logger };

export interface CreateLoggerOptions {
	// Nome do processo ("api", "worker"). Entra em toda linha de log.
	service: string;
	// Ambiente de execução ("development", "production", "test").
	env: string;
	level?: string;
	// Para onde as linhas vão. Sem isto, o pino escreve JSON no stdout.
	// Os testes passam um fluxo em memória para ler o que foi registrado.
	destination?: DestinationStream;
}

// Cabeçalhos que carregam credenciais. O redact do pino troca o valor por
// "[Redacted]" na hora de serializar, mesmo que alguém registre o objeto inteiro
// da requisição por engano. É uma segunda barreira: a primeira é nunca registrar
// cabeçalhos, corpo nem query string (ver apps/api/src/logging.ts).
export const REDACT_PATHS: readonly string[] = [
	"req.headers.authorization",
	"req.headers.cookie",
	"res.headers['set-cookie']",
	"headers.authorization",
	"headers.cookie",
];

// Cria o logger pino compartilhado pela API e pelo worker. Os dois processos usam
// a mesma função para que toda linha de log seja JSON com os mesmos campos base.
export function createLogger(options: CreateLoggerOptions): Logger {
	const pinoOptions = {
		level: options.level ?? "info",
		// "service" e "env" aparecem em toda linha, o que permite filtrar por processo.
		base: { service: options.service, env: options.env },
		redact: { paths: [...REDACT_PATHS], censor: "[Redacted]" },
		timestamp: pino.stdTimeFunctions.isoTime,
	};
	return options.destination
		? pino(pinoOptions, options.destination)
		: pino(pinoOptions);
}
