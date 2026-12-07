import type { EventEmitter } from "node:events";
import type { ExecuteStepContext } from "@flowops/workflow-engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startStep, type StepClock, type StepHandle } from "./executor.js";

// Uma thread real não deixa o teste escolher a ordem dos eventos: a mensagem e o
// erro viajam por portas diferentes, e o Node pode entregá-los em qualquer ordem
// (principalmente no Linux). Aqui a Worker é falsa, e o teste emite os eventos na
// ordem que quer, do lado do pai. O código de produção não ganha nenhum gancho.

interface FakeWorker extends EventEmitter {
	terminateCalls: number;
}

const created = vi.hoisted(() => [] as FakeWorker[]);

vi.mock("node:worker_threads", async () => {
	const { EventEmitter } = await import("node:events");
	const { PassThrough } = await import("node:stream");
	class Worker extends EventEmitter implements FakeWorker {
		stdout = new PassThrough();
		stderr = new PassThrough();
		terminateCalls = 0;

		constructor() {
			super();
			created.push(this);
		}

		terminate(): Promise<number> {
			this.terminateCalls += 1;
			return Promise.resolve(1);
		}
	}
	return { Worker };
});

// O relógio nunca anda e o temporizador nunca dispara: só os eventos decidem.
const stoppedClock: StepClock = {
	now: () => 0,
	setTimer: () => ({}),
	clearTimer: () => undefined,
};

const request: ExecuteStepContext = {
	node: { id: "t", type: "manual_trigger", config: {} },
	input: null,
	stepOutputs: new Map(),
	attempt: 1,
	faultInjectionEnabled: false,
};

const SUCCESS = { status: "succeeded", output: {} } as const;
const INTERNAL = { status: "failed", code: "step_internal_error" } as const;

function startFake(): { handle: StepHandle; worker: FakeWorker } {
	const handle = startStep(request, {
		threadFile: new URL("file:///fake-thread.js"),
		clock: stoppedClock,
	});
	const worker = created.at(-1);
	if (worker === undefined)
		throw new Error("the fake Worker was not created");
	return { handle, worker };
}

afterEach(() => {
	created.length = 0;
});

describe("order of thread events", () => {
	it("keeps a response followed by an error and the exit", async () => {
		const { handle, worker } = startFake();

		worker.emit("message", SUCCESS);
		// Sem ouvinte, emit("error") lançaria aqui, como um erro tardio da thread
		// real derrubaria o processo do worker.
		expect(worker.listenerCount("error")).toBeGreaterThan(0);
		worker.emit("error", new Error("FICTITIOUS-LATE-MARKER"));
		worker.emit("exit", 1);

		expect(await handle.result).toEqual(SUCCESS);
		await handle.ended;
	});

	it("reports an error that arrives before the response", async () => {
		const { handle, worker } = startFake();

		worker.emit("error", new Error("FICTITIOUS-EARLY-MARKER"));
		worker.emit("message", SUCCESS);
		worker.emit("exit", 1);

		expect(await handle.result).toEqual(INTERNAL);
		await handle.ended;
	});
});

describe("cancel()", () => {
	it("asks for terminate() once after an outcome and several cancel() calls", async () => {
		const { handle, worker } = startFake();

		worker.emit("message", SUCCESS);
		handle.cancel();
		handle.cancel();
		handle.cancel();
		worker.emit("exit", 1);

		expect(await handle.result).toEqual(SUCCESS);
		await handle.ended;
		expect(worker.terminateCalls).toBe(1);
	});

	it("asks for terminate() once when canceled several times", async () => {
		const { handle, worker } = startFake();

		handle.cancel();
		handle.cancel();
		worker.emit("exit", 1);

		expect(await handle.result).toEqual({ status: "canceled" });
		await handle.ended;
		expect(worker.terminateCalls).toBe(1);
	});
});
