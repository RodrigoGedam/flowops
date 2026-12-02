import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { Logger } from "@flowops/observability";
import type { Options } from "pino-http";
import { safeErrorFields } from "./safe-error.js";

// Caminho sem a query string. A query pode trazer tokens (?token=...), e o log
// só precisa saber qual rota foi chamada.
export function pathOf(
	req: IncomingMessage & { originalUrl?: string },
): string {
	const url = req.originalUrl ?? req.url ?? "";
	const queryStart = url.indexOf("?");
	return queryStart === -1 ? url : url.slice(0, queryStart);
}

// Gera o ID de correlação no servidor. O cabeçalho x-request-id enviado pelo
// cliente é ignorado: um valor escolhido por quem chama poderia forjar ou
// confundir a busca nos logs.
export function newRequestId(): string {
	return randomUUID();
}

// Configuração do pino-http usado pelo nestjs-pino. Usa a MESMA instância de
// logger do worker, criada em @flowops/observability.
//
// O que a linha de log da requisição tem: ID, método, caminho (sem query), status
// e duração. O que ela NÃO tem, por escolha: corpo, query string e cabeçalhos.
// Os serializadores abaixo são explícitos: mesmo que alguém registre `req` ou
// `res` por engano, só estes campos saem. O `redact` do logger fica como segunda
// barreira para cabeçalhos sensíveis.
export function httpLoggingOptions(logger: Logger): Options {
	return {
		logger,
		// A linha da requisição leva só o ID; os demais campos vêm dos objetos abaixo.
		quietReqLogger: true,
		wrapSerializers: false,
		customAttributeKeys: { reqId: "requestId" },
		genReqId: newRequestId,
		serializers: {
			req: (req: IncomingMessage) => ({
				method: req.method,
				path: pathOf(req),
			}),
			res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
		},
		// Objeto da linha final: campos explícitos, sem repassar `res` nem `req`.
		customSuccessObject: (req, res, value: { responseTime?: unknown }) => ({
			method: req.method,
			path: pathOf(req),
			statusCode: res.statusCode,
			responseTime: value.responseTime,
		}),
		customErrorObject: (
			req,
			res,
			_error,
			value: { responseTime?: unknown; err?: unknown },
		) => ({
			method: req.method,
			path: pathOf(req),
			statusCode: res.statusCode,
			responseTime: value.responseTime,
			// Só classe, código e stack sem a mensagem (ver safe-error.ts).
			error: safeErrorFields(value.err),
		}),
	};
}
