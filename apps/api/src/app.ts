import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
	FastifyAdapter,
	type NestFastifyApplication,
} from "@nestjs/platform-fastify";
import type { Logger } from "@flowops/observability";
import { AppModule } from "./app.module.js";

// Monta a aplicação sem abrir a porta (quem chama decide: main.ts escuta, os
// testes usam inject()).
//
// Por que Fastify (ADR 0003): a API precisa limitar o corpo bruto antes da rota
// e, nas rotas com JSON externo, trocar o parser JSON padrão pelo leitor próprio
// (ENG-P13 e ENG-L01). O ponto de troca é o `addContentTypeParser` do Fastify,
// que entra aqui, na criação do adapter, quando a 2.6a chegar. O `bodyLimit` também
// fica para a rota que precisar dele.
// `extraControllers` existe para os testes registrarem rotas que lançam erros.
export async function createApp(
	logger: Logger,
	extraControllers: Type[] = [],
): Promise<NestFastifyApplication> {
	const app = await NestFactory.create<NestFastifyApplication>(
		AppModule.register(logger, extraControllers),
		new FastifyAdapter({
			// ID próprio do Fastify, só como reserva: o ID de correlação usado nos logs e
			// nas respostas é o gerado em logging.ts. Cabeçalhos do cliente são ignorados.
			requestIdHeader: false,
			genReqId: () => randomUUID(),
		}),
		// O logger do próprio Nest é o mesmo pino: nada sai fora do formato JSON.
		{ bufferLogs: true, logger: false },
	);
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
