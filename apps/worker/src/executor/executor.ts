import { performance } from "node:perf_hooks";
import { Worker } from "node:worker_threads";
import type { ExecuteStepContext } from "@flowops/workflow-engine";
import { isStepResultMessage, type StepRunResult } from "./protocol.js";

export type { StepRunResult } from "./protocol.js";

// ENG-J12: prazo de cada tentativa. É uma constante de propósito: nenhum grafo,
// variável de ambiente ou linha de comando consegue mudá-lo.
export const STEP_DEADLINE_MS = 10_000;

// Teto da memória da thread. Quando a memória cresce aos poucos, só a thread cai
// (ERR_WORKER_OUT_OF_MEMORY). Uma única alocação enorme ainda pode derrubar o
// processo inteiro: a nota técnica da 2.5a registra essa limitação.
const THREAD_MAX_OLD_GENERATION_MB = 128;

// Relógio e temporizador. Os testes injetam um relógio controlado para provar os
// limites do prazo sem esperar 10 s.
export interface StepClock {
	now(): number;
	setTimer(callback: () => void, delayMs: number): unknown;
	clearTimer(handle: unknown): void;
}

// Opções só para os testes. Sem elas, valem a thread real e o relógio real.
export interface StartStepOptions {
	threadFile?: URL;
	clock?: StepClock;
}

export interface StepHandle {
	// Resolve com o primeiro desfecho. Nunca rejeita e não espera a thread terminar.
	result: Promise<StepRunResult>;
	// Resolve quando a thread terminou (evento `exit`) ou nem chegou a existir.
	ended: Promise<void>;
	// Sem resultado ainda, ele passa a ser `canceled`, e a thread é encerrada. Depois
	// de um desfecho, não faz nada: a thread já foi encerrada por ele.
	cancel(): void;
}

// performance.now() é monotônico: não volta nem salta quando o relógio do sistema é
// ajustado (NTP, horário de verão, ajuste manual). Date.now() poderia encurtar ou
// alongar o prazo de uma tentativa.
const realClock: StepClock = {
	now: () => performance.now(),
	setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
	clearTimer: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

const stepThreadFile = new URL("./step-thread.js", import.meta.url);

function timeout(): StepRunResult {
	return { status: "failed", code: "step_timeout" };
}

// Só o código sai do executor. A mensagem, a pilha e a causa do erro original são
// descartadas, porque podem conter dados do input (por exemplo, um valor citado
// numa mensagem de exceção) e o resultado acaba gravado e exibido.
function internalError(): StepRunResult {
	return { status: "failed", code: "step_internal_error" };
}

// Roda uma etapa numa worker_thread nova (ENG-J16) e devolve na hora, sem lançar.
//
// O código das etapas é síncrono, mas rodá-lo no loop principal travaria tudo o que
// o worker precisa fazer enquanto a etapa executa: o heartbeat do lease (J05) e o
// próprio prazo (J12). Um laço síncrono de 31 s impediria qualquer temporizador de
// disparar. Em outra thread, o loop principal continua livre e pode encerrá-la.
export function startStep(
	request: ExecuteStepContext,
	options: StartStepOptions = {},
): StepHandle {
	const clock = options.clock ?? realClock;
	const threadFile = options.threadFile ?? stepThreadFile;

	let resolveResult!: (result: StepRunResult) => void;
	const result = new Promise<StepRunResult>((resolve) => {
		resolveResult = resolve;
	});
	let resolveEnded!: () => void;
	const ended = new Promise<void>((resolve) => {
		resolveEnded = resolve;
	});

	let worker: Worker | undefined;
	let timer: unknown;
	let settled = false;

	// O relógio é lido imediatamente antes de criar a thread: a partida dela (carregar
	// o módulo e copiar os dados) também conta no prazo da tentativa.
	const startedAt = clock.now();
	const elapsed = (): number => clock.now() - startedAt;
	const deadlineReached = (): boolean => elapsed() >= STEP_DEADLINE_MS;

	function stopThread(): void {
		// terminate() depois do exit não faz nada. O catch evita uma rejeição solta.
		void worker?.terminate().catch(() => undefined);
	}

	// O primeiro desfecho vale; os seguintes são ignorados. Todo desfecho cancela o
	// temporizador e encerra a thread.
	function settle(outcome: StepRunResult): void {
		if (settled) return;
		settled = true;
		if (timer !== undefined) clock.clearTimer(timer);
		timer = undefined;
		resolveResult(outcome);
		stopThread();
	}

	// O tempo é conferido também quando um evento da thread é processado, e não só no
	// temporizador. A resposta pode chegar perto do limite e esperar na fila do event
	// loop enquanto o temporizador já venceu: quem for processado primeiro decide, e
	// com 10.000 ms ou mais o resultado é sempre `step_timeout` (J12).
	function settleFailure(): void {
		settle(deadlineReached() ? timeout() : internalError());
	}

	function onMessage(message: unknown): void {
		if (deadlineReached()) settle(timeout());
		else settle(isStepResultMessage(message) ? message : internalError());
	}

	// Um temporizador pode disparar um pouco antes do que o relógio monotônico mede.
	// Nesse caso ele não decide nada e é rearmado com o que falta.
	function onTimer(): void {
		timer = undefined;
		if (settled) return;
		const remaining = STEP_DEADLINE_MS - elapsed();
		if (remaining > 0) timer = clock.setTimer(onTimer, remaining);
		else settle(timeout());
	}

	try {
		worker = new Worker(threadFile, {
			// A cópia estruturada acontece aqui dentro: mudar o request depois não
			// muda a etapa. Dados que não podem ser copiados lançam DataCloneError.
			workerData: request,
			// Ambiente vazio: a thread não recebe as variáveis do worker, como a
			// DATABASE_URL. A etapa não precisa de nenhuma, e um defeito nela não tem
			// como vazar um segredo que não está ao seu alcance.
			env: {},
			// Sem as opções de linha de comando do processo (por exemplo, as de um
			// test runner ou de um depurador).
			execArgv: [],
			// Sem isto, o que a thread escreve em stdout e stderr sai no processo do
			// worker, e um erro impresso por uma etapa levaria dados do input ao log.
			// Com `true`, a saída vai para streams próprios, drenados abaixo.
			stdout: true,
			stderr: true,
			resourceLimits: {
				maxOldGenerationSizeMb: THREAD_MAX_OLD_GENERATION_MB,
			},
		});
	} catch {
		settleFailure();
		resolveEnded();
		return { result, ended, cancel: () => settle({ status: "canceled" }) };
	}

	// Drena a saída da thread sem encaminhá-la a lugar nenhum. Um stream que ninguém
	// lê acumularia tudo em memória.
	worker.stdout.resume();
	worker.stderr.resume();
	worker.on("message", onMessage);
	worker.on("messageerror", settleFailure);
	// Este ouvinte fica ativo até o exit: um `error` sem ouvinte derrubaria o worker
	// inteiro, mesmo depois de a tentativa já ter um resultado.
	worker.on("error", settleFailure);
	worker.once("exit", () => {
		// Thread que termina sem responder, com qualquer código de saída.
		settleFailure();
		resolveEnded();
	});
	timer = clock.setTimer(onTimer, Math.max(0, STEP_DEADLINE_MS - elapsed()));

	// result e ended são separados porque o loop principal precisa do resultado assim
	// que ele existe, para gravar dentro do lease. A thread pode demorar a terminar
	// depois disso (terminate() é assíncrono). Quem precisa saber que não restou
	// thread viva, como o encerramento do processo, espera o ended.
	//
	// cancel() só chama o settle(): todo desfecho já pede o encerramento da thread.
	// Depois de um desfecho, a thread já foi encerrada, e cancel() não faz nada.
	return { result, ended, cancel: () => settle({ status: "canceled" }) };
}
