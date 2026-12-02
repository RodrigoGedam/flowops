import {
	Catch,
	HttpException,
	Inject,
	type ArgumentsHost,
	type ExceptionFilter,
} from "@nestjs/common";
import type { Logger } from "@flowops/observability";
import { LOGGER } from "./logger.token.js";
import {
	isErrorStatus,
	problem,
	requestIdOf,
	sendProblem,
	type ProblemError,
	type ReplyLike,
	type RequestLike,
} from "./problem-details.js";
import { safeErrorFields } from "./safe-error.js";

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
		const requestId = requestIdOf(http.getRequest<RequestLike>());
		const reply = http.getResponse<ReplyLike>();

		// Uma HttpException com status 4xx ou 5xx válido mantém o status (410, 503...).
		// Sem status HTTP válido, ou sem ser HttpException, a falha é um 500.
		const status =
			exception instanceof HttpException ? exception.getStatus() : 0;
		if (exception instanceof HttpException && isErrorStatus(status)) {
			if (status >= 500) {
				// O texto de uma exceção 5xx pode ter sido escrito com dados internos:
				// o cliente recebe só um texto genérico e a causa fica no log.
				this.logFailure(requestId, exception);
				sendProblem(
					reply,
					problem(
						status,
						"The server could not complete the request.",
						requestId,
					),
				);
				return;
			}
			const body = problem(
				status,
				// 404 do roteador: texto fixo, sem repetir o que o cliente enviou.
				status === 404
					? "The requested resource was not found."
					: exception.message,
				requestId,
			);
			const errors = readErrors(exception.getResponse());
			if (errors) {
				body.errors = errors;
			}
			sendProblem(reply, body);
			return;
		}

		// Erro inesperado: o cliente recebe só um texto genérico. A mensagem e a stack
		// podem revelar caminhos, SQL ou dados internos. Para achar a causa, procure no
		// log o requestId que o cliente recebeu no cabeçalho x-request-id ou no corpo.
		this.logFailure(requestId, exception);
		sendProblem(
			reply,
			problem(500, "An unexpected error occurred.", requestId),
		);
	}

	// O log leva a classe, um código seguro e a stack sem a mensagem (safe-error.ts):
	// nunca a exceção inteira, cuja mensagem, causa e propriedades podem ter dados sensíveis.
	private logFailure(requestId: string, exception: unknown): void {
		this.logger.error(
			{ requestId, error: safeErrorFields(exception) },
			"unhandled exception",
		);
	}
}
