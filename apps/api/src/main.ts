import { createLogger } from "@flowops/observability";
import { closeWithSignal, createApp } from "./app.js";
import { EnvError, loadEnv, type ApiEnv } from "./env.js";

// Prazo máximo para encerrar. Passado esse tempo, o processo sai com código 1: um
// orquestrador (Docker, Kubernetes) acabaria matando-o à força de qualquer jeito,
// e preferimos registrar que o encerramento não terminou.
const SHUTDOWN_TIMEOUT_MS = 10_000;

function readEnv(): ApiEnv {
	try {
		return loadEnv();
	} catch (error) {
		// Só o nome das variáveis inválidas: o valor pode ser um segredo.
		const message =
			error instanceof EnvError ? error.message : "Invalid environment.";
		process.stderr.write(`${message}\n`);
		process.exit(1);
	}
}

const env = readEnv();
const logger = createLogger({
	service: "api",
	env: env.NODE_ENV,
	level: env.LOG_LEVEL,
});
const app = await createApp(logger);

let shuttingDown = false;

// Este tratador é o ÚNICO dono dos sinais. Não usamos app.enableShutdownHooks():
// ele registraria um segundo tratador de SIGTERM/SIGINT e, no Nest 12, reenviaria o
// sinal ao processo depois de fechar o app, o que disputaria o código de saída com
// este fluxo. Desvio aprovado da ordem 1.5b (nota técnica, FLOW-15B-03).
//
// Único ponto de encerramento, chamado por SIGTERM, SIGINT e (no Windows) pela
// mensagem IPC "shutdown". Passo a passo:
//   1. ignora chamadas repetidas;
//   2. arma o prazo máximo (SHUTDOWN_TIMEOUT_MS);
//   3. app.close(signal) para de aceitar conexões, espera as requisições em andamento
//      e roda os ganchos de encerramento dos módulos, que recebem o sinal real;
//   4. registra o fim e sai com 0 (ou 1, se algo falhar ou o prazo estourar).
async function shutdown(signal: string): Promise<void> {
	if (shuttingDown) {
		return;
	}
	shuttingDown = true;
	logger.info({ signal }, "shutdown started");
	const deadline = setTimeout(() => {
		logger.error("shutdown timed out");
		process.exit(1);
	}, SHUTDOWN_TIMEOUT_MS);
	try {
		await closeWithSignal(app, signal);
		clearTimeout(deadline);
		logger.info("shutdown complete");
		// exitCode (e não exit()) deixa o pino terminar de escrever o último log.
		releaseIpc();
		process.exitCode = 0;
	} catch {
		clearTimeout(deadline);
		logger.error("shutdown failed");
		releaseIpc();
		process.exitCode = 1;
	}
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
// No Windows, process.kill(pid, "SIGTERM") mata o processo sem chamar o tratador.
// Por isso o teste de processo pede o encerramento por uma mensagem IPC. Esse canal
// só existe com opt-in explícito (FLOWOPS_TEST_IPC_SHUTDOWN=1) e com IPC disponível:
// em produção, nenhuma mensagem de fora consegue encerrar o processo.
function onMessage(message: unknown): void {
	if (message === "shutdown") {
		void shutdown("ipc");
	}
}
if (process.env.FLOWOPS_TEST_IPC_SHUTDOWN === "1" && process.send) {
	process.on("message", onMessage);
}

// Com canal IPC, o ouvinte de mensagens mantém o processo vivo. Ao encerrar, solta
// o ouvinte e fecha o canal para o processo terminar sozinho.
function releaseIpc(): void {
	process.off("message", onMessage);
	if (process.connected) {
		process.disconnect();
	}
}

// Falha ao abrir a porta (ocupada, host inválido): registra e sai com 1.
try {
	await app.listen({ host: env.HOST, port: env.PORT });
	// Com PORT=0 o sistema escolhe a porta: o log informa a porta efetiva.
	const address = app.getHttpServer().address();
	const port =
		typeof address === "object" && address ? address.port : env.PORT;
	logger.info({ host: env.HOST, port }, "api ready");
} catch {
	logger.error("api failed to listen");
	process.exit(1);
}
