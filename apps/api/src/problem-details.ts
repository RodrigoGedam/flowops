import { STATUS_CODES } from "node:http";

// O `fastify` é dependência do adapter, não nossa: descrevemos só o que usamos.
export interface RequestLike {
	id: string;
	raw: object;
}

export interface ReplyLike {
	status(code: number): ReplyLike;
	header(name: string, value: string): ReplyLike;
	// `never` deixa o FastifyReply real (cujo send tem tipos genéricos longos) satisfazer
	// esta interface; o envio de verdade está em sendProblem.
	send(payload: never): unknown;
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

// O ID foi gerado pelo servidor ao receber a requisição (logging.ts). Erros que o
// Fastify resolve antes do middleware (URL inválida, por exemplo) usam o ID do
// próprio Fastify, que também é gerado no servidor.
export function requestIdOf(request: RequestLike): string {
	const id = (request.raw as { id?: unknown }).id;
	return typeof id === "string" ? id : request.id;
}

// Só status 4xx e 5xx são respostas de erro válidas.
export function isErrorStatus(status: number): boolean {
	return (
		Number.isInteger(status) &&
		status >= 400 &&
		status <= 599 &&
		STATUS_CODES[status] !== undefined
	);
}

export function problem(
	status: number,
	detail: string,
	requestId: string,
): ProblemDetails {
	return {
		type: "about:blank",
		title: STATUS_CODES[status] ?? "Error",
		status,
		detail,
		requestId,
	};
}

// Único ponto que escreve a resposta de erro: o filtro de exceções e o tratador
// de erros do Fastify usam este mesmo envio, com o mesmo formato e o mesmo ID.
export function sendProblem(reply: ReplyLike, body: ProblemDetails): void {
	void reply
		.status(body.status)
		.header("content-type", "application/problem+json; charset=utf-8")
		.header("x-request-id", body.requestId)
		.send(body as never);
}
