import { Worker } from "node:worker_threads";
import {
	executeStep,
	type ExecuteStepContext,
	type JsonValue,
} from "@flowops/workflow-engine";
import { beforeAll, describe, expect, it } from "vitest";
import { isStepResultMessage } from "./protocol.js";
import { distUrl, requireDist, withDeadline } from "./testing/support.js";

const THREAD_FILE = "step-thread.js";
const WAIT_MS = 10_000;
// A espera da saída e a do terminate() somam 15 s, abaixo do timeout de 20 s do teste.
const TERMINATE_MS = 5_000;

beforeAll(() => requireDist(THREAD_FILE));

interface ThreadRun {
	messages: unknown[];
	exitCode: number;
}

// Cria a thread real direto, sem o startStep, e junta tudo o que ela enviou até sair.
async function runThread(request: ExecuteStepContext): Promise<ThreadRun> {
	const worker = new Worker(distUrl(THREAD_FILE), {
		workerData: request,
		env: {},
		execArgv: [],
	});
	const messages: unknown[] = [];
	worker.on("message", (message) => messages.push(message));
	const exited = new Promise<number>((resolve, reject) => {
		worker.once("exit", resolve);
		worker.once("error", reject);
	});
	try {
		const exitCode = await withDeadline(exited, WAIT_MS, "thread exit");
		return { messages, exitCode };
	} finally {
		await withDeadline(
			worker.terminate(),
			TERMINATE_MS,
			"thread terminate",
		);
	}
}

function nest(value: JsonValue, arrays: number): JsonValue {
	for (let depth = 0; depth < arrays; depth++) value = [value];
	return value;
}

// ENG-T09: `b` copia a saída inteira de `a` para dentro de um objeto. A saída de `b`
// tem um nível a mais que a de `a`.
function copyStep(previousOutput: JsonValue): ExecuteStepContext {
	return {
		node: {
			id: "b",
			type: "transform",
			config: { mapping: { k: { path: "$steps.a" } } },
		},
		input: {},
		stepOutputs: new Map([["a", previousOutput]]),
		attempt: 1,
		faultInjectionEnabled: false,
	};
}

describe("step thread", { timeout: 20_000 }, () => {
	it("T09 sends only output_too_deep for an output of depth 33", async () => {
		// Saída de `a` com profundidade 32 → saída de `b` com 33.
		const run = await runThread(copyStep({ k: nest("x", 31) }));

		expect(run.messages).toEqual([
			{ status: "failed", code: "output_too_deep" },
		]);
		expect(run.exitCode).toBe(0);
	});

	it("T09 sends the whole output of depth 32 across the thread", async () => {
		const request = copyStep({ k: nest("x", 30) });
		const run = await runThread(request);

		const expected = executeStep(request);
		expect(expected.status).toBe("succeeded");
		expect(run.messages).toEqual([expected]);
		expect(isStepResultMessage(run.messages[0])).toBe(true);
	});
});
