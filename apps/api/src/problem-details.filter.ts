import {
	Catch,
	HttpException,
	HttpStatus,
	Inject,
	type ArgumentsHost,
	type ExceptionFilter,
} from "@nestjs/common";
import type { Logger } from "@flowops/observability";
import { LOGGER } from "./logger.token.js";

// O `fastify` é dependência do adapter, não nossa: descrevemos só o que o filtro usa.
interface RequestLike {
	id: string;
	raw: object;
}

interface ReplyLike {
	status(code: number): ReplyLike;
	header(name: string, value: string): ReplyLike;
	send(payload: unknown): unknown;
}

// Um item de errors[] (RFC 9457 deixa a forma livre; usamos detail e, se houver,
// pointer para o campo com problema).
export interface ProblemError {
	detail: string;
	pointer?: string;
}

// Corpo de application/problem+json (RFC 9457). `type` fica "about:blank": o
// problema não tem página própria, então `title` (o texto padrão do status) basta.
export interface ProblemDetails {
	type: string;
	title: string;
	status: number;
	detail: string;
	requestId: string;
	errors?: ProblemError[];
}

const TITLES: Readonly<Record<number, string>> = {
	400: "Bad Request",
	401: "Unauthorized",
	403: "Forbidden",
	404: "Not Found",
	405: "Method Not Allowed",
	409: "Conflict",
	413: "Payload Too Large",
	415: "Unsupported Media Type",
	422: "Unprocessable Entity",
	429: "Too Many Requests",
	500: "Internal Server Error",
};

// Só aceita itens com a forma esperada: o filtro nunca repassa um objeto de erro
// qualquer ao cliente.
function readErrors(response: unknown): ProblemError[] | undefined {
	if (typeof response !== "object" || response === null) {
		return undefined;
	}
	const raw = (response as { errors?: unknown }).errors;
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const items: ProblemError[] = [];
	for (const item of raw as unknown[]) {
		if (typeof item !== "object" || item === null) {
			continue;
		}
		const { detail, pointer } = item as Record<string, unknown>;
		if (typeof detail === "string") {
			items.push(
				typeof pointer === "string" ? { detail, pointer } : { detail },
			);
		}
	}
	return items.length > 0 ? items : undefined;
}

// Filtro global: toda exceção da API sai como application/problem+json.
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
	constructor(@Inject(LOGGER) private readonly logger: Logger) {}

	catch(exception: unknown, host: ArgumentsHost): void {
		const http = host.switchToHttp();
		const request = http.getRequest<RequestLike>();
		const reply = http.getResponse<ReplyLike>();
		// O ID foi gerado pelo servidor ao receber a requisição (logging.ts). O mesmo
		// valor está no log, no cabeçalho x-request-id e no campo requestId.
		const requestId =
			(request.raw as { id?: unknown }).id?.toString() ?? request.id;

		let body: ProblemDetails;
		if (exception instanceof HttpException && exception.getStatus() < 500) {
			const status = exception.getStatus();
			body = {
				type: "about:blank",
				title: TITLES[status] ?? HttpStatus[status] ?? "Error",
				status,
				// 404 do roteador: texto fixo, sem repetir o que o cliente enviou.
				detail:
					status === 404
						? "The requested resource was not found."
						: exception.message,
				requestId,
			};
			const errors = readErrors(exception.getResponse());
			if (errors) {
				body.errors = errors;
			}
		} else {
			// Erro inesperado (ou 5xx): o cliente recebe só um texto genérico. A mensagem
			// e a stack podem revelar caminhos, SQL ou dados internos, então ficam no
			// log. Para achar o erro, procure no log o requestId que o cliente recebeu
			// no cabeçalho x-request-id ou no corpo.
			this.logger.error(
				{ requestId, err: exception },
				"unhandled exception",
			);
			body = {
				type: "about:blank",
				title: TITLES[500] ?? "Internal Server Error",
				status: 500,
				detail: "An unexpected error occurred.",
				requestId,
			};
		}

		void reply
			.status(body.status)
			.header("content-type", "application/problem+json; charset=utf-8")
			.header("x-request-id", requestId)
			.send(body);
	}
}
