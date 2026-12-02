import { createLogger } from "@flowops/observability";
import { EnvError, loadEnv, type WorkerEnv } from "./env.js";
import { startIdleLoop } from "./idle-loop.js";

// Prazo máximo para encerrar (ver a explicação em apps/api/src/main.ts).
const SHUTDOWN_TIMEOUT_MS = 10_000;

function readEnv(): WorkerEnv {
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
	service: "worker",
	env: env.NODE_ENV,
	level: env.LOG_LEVEL,
});
const idleLoop = startIdleLoop();

let shuttingDown = false;

// Único ponto de encerramento, chamado por SIGTERM, SIGINT e (no Windows) pela
// mensagem IPC "shutdown". Passo a passo:
//   1. ignora chamadas repetidas;
//   2. arma o prazo máximo, para um encerramento travado não deixar o processo preso;
//   3. cancela o laço ocioso (na 2.4b, também espera o job em andamento);
//   4. registra o fim; sem mais nada ativo, o processo termina com código 0.
function shutdown(signal: string): void {
	if (shuttingDown) {
		return;
	}
	shuttingDown = true;
	logger.info({ signal }, "shutdown started");
	const deadline = setTimeout(() => {
		logger.error("shutdown timed out");
		process.exit(1);
	}, SHUTDOWN_TIMEOUT_MS);
	idleLoop.stop();
	clearTimeout(deadline);
	logger.info("shutdown complete");
	releaseIpc();
	// exitCode (e não exit()) deixa o pino terminar de escrever o último log.
	process.exitCode = 0;
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
// No Windows, process.kill(pid, "SIGTERM") mata o processo sem chamar o tratador.
// Por isso o teste de processo pede o encerramento por uma mensagem IPC. Esse canal
// só existe com opt-in explícito (FLOWOPS_TEST_IPC_SHUTDOWN=1) e com IPC disponível.
function onMessage(message: unknown): void {
	if (message === "shutdown") {
		shutdown("ipc");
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

logger.info("worker ready");
