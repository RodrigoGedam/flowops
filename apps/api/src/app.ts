import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { Provider, Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
	FastifyAdapter,
	type NestFastifyApplication,
} from "@nestjs/platform-fastify";
import type { Logger } from "@flowops/observability";
import { Logger as NestLogger } from "nestjs-pino";
import { AppModule } from "./app.module.js";
import {
	isErrorStatus,
	problem,
	sendProblem,
	type ReplyLike,
	type RequestLike,
} from "./problem-details.js";
import { safeErrorFields } from "./safe-error.js";

// Só para os testes: rotas e providers extras (por exemplo, uma rota que falha).
export interface AppExtras {
	controllers?: Type[];
	providers?: Provider[];
}

// Monta a aplicação sem abrir a porta (quem chama decide: main.ts escuta, os
// testes usam inject()).
//
// CONTRATO: uma aplicação e um logger por processo. O middleware de log do
// nestjs-pino guarda o logger em estado do módulo, então recriar o app com outro
// destino no mesmo processo pode continuar escrevendo no destino antigo. Os testes
// criam um app por arquivo de teste (o Vitest isola cada arquivo num processo/módulo).
//
// Por que Fastify (ADR 0003): a API precisa limitar o corpo bruto antes da rota
// e, nas rotas com JSON externo, trocar o parser JSON padrão pelo leitor próprio
// (ENG-P13 e ENG-L01). O ponto de troca é o `addContentTypeParser` do Fastify,
// que entra aqui, na criação do adapter, quando a 2.6a chegar. O `bodyLimit` também
// fica para a rota que precisar dele.
export async function createApp(
	logger: Logger,
	extras: AppExtras = {},
): Promise<NestFastifyApplication> {
	const app = await NestFactory.create<NestFastifyApplication>(
		AppModule.register(logger, extras),
		new FastifyAdapter({
			// ID próprio do Fastify: vale para os erros que ele resolve antes do middleware
			// de log. Nos demais, o ID de correlação é o gerado em logging.ts. Cabeçalhos
			// do cliente são ignorados.
			requestIdHeader: false,
			genReqId: () => randomUUID(),
			// Erros do próprio Fastify (URL malformada, por exemplo) não passam pelo filtro
			// de exceções do Nest. Este tratador os devolve no mesmo formato RFC 9457.
			frameworkErrors: (
				error: unknown,
				request: RequestLike,
				reply: ReplyLike,
			) => {
				const requestId = request.id;
				logger.error(
					{ requestId, error: safeErrorFields(error) },
					"framework error",
				);
				const status = (error as { statusCode?: unknown }).statusCode;
				const code =
					typeof status === "number" && isErrorStatus(status)
						? status
						: 500;
				sendProblem(
					reply,
					problem(
						code,
						code >= 500
							? "An unexpected error occurred."
							: "The request could not be processed.",
						requestId,
					),
				);
			},
		}),
		// bufferLogs guarda os logs de inicialização do Nest até o useLogger abaixo
		// trocar o logger do framework pelo pino compartilhado: nada sai fora de JSON.
		{ bufferLogs: true },
	);
	app.useLogger(app.get(NestLogger));
	// Devolve o ID de correlação em toda resposta (sucesso ou erro). O filtro de
	// exceções já o coloca nos erros; aqui ele chega também às respostas 2xx.
	app.getHttpAdapter()
		.getInstance()
		.addHook("onSend", (request, reply, _payload, done) => {
			const id = (request.raw as { id?: unknown }).id;
			if (typeof id === "string") {
				void reply.header("x-request-id", id);
			}
			done();
		});
	return app;
}

// O Nest aceita o sinal em close(signal) e o repassa aos ganchos
// beforeApplicationShutdown e onApplicationShutdown, mas a interface pública o
// declara sem parâmetro. Este helper concentra o ajuste de tipo num só lugar.
export function closeWithSignal(
	app: NestFastifyApplication,
	signal: string,
): Promise<void> {
	return (app as unknown as { close(signal?: string): Promise<void> }).close(
		signal,
	);
}
