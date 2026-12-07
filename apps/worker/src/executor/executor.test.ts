import {
	executeStep,
	type ExecuteStepContext,
	type GraphNode,
	type JsonValue,
} from "@flowops/workflow-engine";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
	startStep,
	type StartStepOptions,
	type StepClock,
	type StepHandle,
} from "./executor.js";
import { distUrl, requireDist, withDeadline } from "./testing/support.js";

// Estes testes importam o startStep de src/, mas toda thread roda do dist/ (veja
// testing/support.ts). Por isso cada teste passa o arquivo da thread compilada.
const THREADS = {
	step: "step-thread.js",
	echo: "testing/echo-thread.js",
	throws: "testing/throw-thread.js",
	rejects: "testing/reject-thread.js",
	silent: "testing/silent-thread.js",
	busy: "testing/busy-thread.js",
	replyTwice: "testing/reply-twice-thread.js",
	env: "testing/env-thread.js",
	memory: "testing/memory-thread.js",
} as const;
type ThreadName = keyof typeof THREADS;

const WAIT_MS = 10_000;
// Uma thread ocupada por mais tempo que qualquer teste: só termina se for encerrada.
const LONG_BUSY_MS = 60_000;

beforeAll(() => requireDist(...Object.values(THREADS)));

const trigger: GraphNode = { id: "t", type: "manual_trigger", config: {} };

function request(
	input: unknown,
	overrides: Partial<ExecuteStepContext> = {},
): ExecuteStepContext {
	return {
		node: trigger,
		input: input as JsonValue,
		stepOutputs: new Map(),
		attempt: 1,
		faultInjectionEnabled: false,
		...overrides,
	};
}

const started: StepHandle[] = [];

function start(
	thread: ThreadName,
	stepRequest: ExecuteStepContext,
	options: Omit<StartStepOptions, "threadFile"> = {},
): StepHandle {
	const handle = startStep(stepRequest, {
		threadFile: distUrl(THREADS[thread]),
		...options,
	});
	started.push(handle);
	return handle;
}

// Cada teste aguarda o ended de todas as threads que criou, mesmo quando falha: o
// cancel() encerra a que ainda estiver viva, e a espera tem prazo.
afterEach(async () => {
	const handles = started.splice(0);
	for (const handle of handles) handle.cancel();
	await withDeadline(
		Promise.all(handles.map((handle) => handle.ended)),
		WAIT_MS,
		"threads ended",
	);
});

function result(handle: StepHandle) {
	return withDeadline(handle.result, WAIT_MS, "step result");
}

function ended(handle: StepHandle) {
	return withDeadline(handle.ended, WAIT_MS, "thread ended");
}

// Diz se a promessa já resolveu, depois de dar uma volta ao event loop.
async function isSettled(promise: Promise<unknown>): Promise<boolean> {
	let settled = false;
	void promise.then(() => {
		settled = true;
	});
	await new Promise((resolve) => setTimeout(resolve, 50));
	return settled;
}

// Espera, com prazo, o aviso que a thread dá pela memória compartilhada.
async function waitForSignal(flag: Int32Array): Promise<void> {
	const waiting = Atomics.waitAsync(flag, 0, 0, WAIT_MS);
	if (waiting.async) await waiting.value;
	if (Atomics.load(flag, 0) !== 1)
		throw new Error(`timed out after ${WAIT_MS} ms: thread signal`);
}

interface FakeTimer {
	callback: () => void;
	delayMs: number;
	cleared: boolean;
}

// Relógio controlado: o tempo só anda quando o teste muda `time`, e o temporizador
// só dispara quando o teste chama `fire`.
function fakeClock() {
	const timers: FakeTimer[] = [];
	const state = { time: 0 };
	const clock: StepClock = {
		now: () => state.time,
		setTimer(callback, delayMs) {
			const timer = { callback, delayMs, cleared: false };
			timers.push(timer);
			return timer;
		},
		clearTimer(handle) {
			(handle as FakeTimer).cleared = true;
		},
	};
	return { clock, state, timers };
}

const SUCCESS = { status: "succeeded", output: { ok: true } } as const;
const TIMEOUT = { status: "failed", code: "step_timeout" } as const;
const INTERNAL = { status: "failed", code: "step_internal_error" } as const;
const CANCELED = { status: "canceled" } as const;

const exampleInput = {
	order: { id: "ord_001", total_cents: 50001, coupon: null },
	customer: { name: "Cliente Teste" },
} satisfies JsonValue;

async function expectNormalStepStillRuns(): Promise<void> {
	const handle = start("step", request(exampleInput));
	expect(await result(handle)).toEqual({ status: "succeeded", output: {} });
	await ended(handle);
}

describe("startStep with the real thread", { timeout: 20_000 }, () => {
	const cases: [string, ExecuteStepContext][] = [
		["manual_trigger", request(exampleInput)],
		[
			"condition",
			request(exampleInput, {
				node: {
					id: "is_priority",
					type: "condition",
					config: {
						path: "order.total_cents",
						operator: ">",
						value: 50000,
					},
				},
			}),
		],
		[
			"transform with input and $steps",
			request(exampleInput, {
				node: {
					id: "m",
					type: "transform",
					config: {
						mapping: {
							orderId: { path: "order.id" },
							priority: { path: "$steps.is_priority.result" },
							label: { value: { path: "order.id" } },
						},
					},
				},
				stepOutputs: new Map([["is_priority", { result: true }]]),
			}),
		],
		[
			"transform_path_missing",
			request(exampleInput, {
				node: {
					id: "m",
					type: "transform",
					config: { mapping: { d: { path: "order.discount" } } },
				},
			}),
		],
		...[1, 2, 3].map((attempt): [string, ExecuteStepContext] => [
			`fault_injection with n = 2, attempt ${attempt}`,
			request(exampleInput, {
				node: {
					id: "flaky",
					type: "fault_injection",
					config: { fail_first_n_attempts: 2 },
				},
				attempt,
				faultInjectionEnabled: true,
			}),
		]),
		[
			"fault_injection with the flag off",
			request(exampleInput, {
				node: {
					id: "flaky",
					type: "fault_injection",
					config: { fail_first_n_attempts: 0 },
				},
				faultInjectionEnabled: false,
			}),
		],
	];

	it.each(cases)(
		"%s gives the same result as executeStep",
		async (_, req) => {
			const handle = start("step", req);
			expect(await result(handle)).toEqual(executeStep(req));
			await ended(handle);
		},
	);

	it("keeps field and path of transform_path_missing", async () => {
		const handle = start("step", cases[3]![1]);
		expect(await result(handle)).toEqual({
			status: "failed",
			code: "transform_path_missing",
			field: "d",
			path: "order.discount",
		});
	});

	it("carries an own __proto__ key and -0 as data", async () => {
		// O JSON.parse cria a chave própria __proto__, como o leitor do motor.
		const mapping = JSON.parse(
			'{"__proto__": {"path": "order.id"}, "zero": {"path": "zero"}}',
		) as Record<string, { path: string }>;
		const req = request(
			{ ...exampleInput, zero: -0 },
			{ node: { id: "m", type: "transform", config: { mapping } } },
		);
		const outcome = await result(start("step", req));

		expect(outcome.status).toBe("succeeded");
		const output = (outcome as { output: Record<string, JsonValue> })
			.output;
		expect(Object.getPrototypeOf(output)).toBe(Object.prototype);
		expect(Object.hasOwn(output, "__proto__")).toBe(true);
		expect(
			Object.getOwnPropertyDescriptor(output, "__proto__")?.value,
		).toBe("ord_001");
		expect(Object.is(output.zero, -0)).toBe(true);
		expect(JSON.stringify(outcome)).toBe(JSON.stringify(executeStep(req)));
	});
});

describe("deadline with a controlled clock", { timeout: 20_000 }, () => {
	it("accepts a response processed at 9,999 ms", async () => {
		const { clock, state, timers } = fakeClock();
		const handle = start("echo", request(SUCCESS), { clock });
		state.time = 9_999;

		expect(await result(handle)).toEqual(SUCCESS);
		expect(timers).toHaveLength(1);
		expect(timers[0]!.delayMs).toBe(10_000);
		expect(timers[0]!.cleared).toBe(true);
	});

	it("turns a response processed at 10,000 ms into step_timeout before the timer fires", async () => {
		const { clock, state, timers } = fakeClock();
		const handle = start("echo", request(SUCCESS), { clock });
		state.time = 10_000;

		expect(await result(handle)).toEqual(TIMEOUT);
		// O temporizador nunca disparou: quem decidiu foi a resposta.
		expect(timers).toHaveLength(1);
		expect(timers[0]!.cleared).toBe(true);
	});

	it.each<[string, ThreadName]>([
		["a thread error", "throws"],
		["an exit without response", "silent"],
	])(
		"turns %s processed at 10,000 ms into step_timeout",
		async (_, thread) => {
			const { clock, state } = fakeClock();
			const handle = start(thread, request(null), { clock });
			state.time = 10_000;

			expect(await result(handle)).toEqual(TIMEOUT);
		},
	);

	it("times out at 10,000 ms without a response and ends the thread", async () => {
		const { clock, state, timers } = fakeClock();
		const handle = start("busy", request({ busyMs: LONG_BUSY_MS }), {
			clock,
		});
		state.time = 10_000;
		timers[0]!.callback();

		expect(await result(handle)).toEqual(TIMEOUT);
		// O prazo encerrou a thread: o ended resolve muito antes dos 60 s do laço.
		await ended(handle);
	});

	it("re-arms a timer that fires early, at 9,999 ms, with 1 ms", async () => {
		const { clock, state, timers } = fakeClock();
		const handle = start("busy", request({ busyMs: LONG_BUSY_MS }), {
			clock,
		});
		state.time = 9_999;
		timers[0]!.callback();

		expect(await isSettled(handle.result)).toBe(false);
		expect(timers).toHaveLength(2);
		expect(timers[1]!.delayMs).toBe(1);

		state.time = 10_000;
		timers[1]!.callback();
		expect(await result(handle)).toEqual(TIMEOUT);
	});
});

describe("step_internal_error", { timeout: 30_000 }, () => {
	it.each<[string, ThreadName, string]>([
		["an exception", "throws", "FICTITIOUS-THROW-MARKER"],
		["an unhandled rejection", "rejects", "FICTITIOUS-REJECT-MARKER"],
	])("reports %s without its message", async (_, thread, marker) => {
		const outcome = await result(start(thread, request(null)));

		expect(outcome).toEqual(INTERNAL);
		expect(JSON.stringify(outcome)).not.toContain(marker);
		await expectNormalStepStillRuns();
	});

	it("reports an exit with code 0 and no response", async () => {
		expect(await result(start("silent", request(null)))).toEqual(INTERNAL);
		await expectNormalStepStillRuns();
	});

	it("reports a thread file that does not exist", async () => {
		const handle = startStep(request(null), {
			threadFile: distUrl("testing/does-not-exist.js"),
		});
		started.push(handle);

		expect(await result(handle)).toEqual(INTERNAL);
		await ended(handle);
		await expectNormalStepStillRuns();
	});

	it("reports data that cannot be copied, without creating a thread", async () => {
		const handle = start("step", request({ notData: () => undefined }));

		expect(await result(handle)).toEqual(INTERNAL);
		await ended(handle);
		await expectNormalStepStillRuns();
	});

	it("reports a thread that runs out of memory", async () => {
		expect(await result(start("memory", request(null)))).toEqual(INTERNAL);
		await expectNormalStepStillRuns();
	});

	it.each<[string, unknown]>([
		["an unknown status", { status: "done", output: {} }],
		["an unknown code", { status: "failed", code: "disk_full" }],
		["succeeded without output", { status: "succeeded" }],
		[
			"succeeded with undefined output",
			{ status: "succeeded", output: undefined },
		],
		[
			"transform_path_missing without field",
			{ status: "failed", code: "transform_path_missing", path: "a.b" },
		],
		[
			"transform_path_missing without path",
			{ status: "failed", code: "transform_path_missing", field: "a" },
		],
		["a message that is not an object", "succeeded"],
	])("rejects a response with %s", async (_, message) => {
		expect(await result(start("echo", request(message)))).toEqual(INTERNAL);
		await expectNormalStepStillRuns();
	});
});

describe("first outcome, cancel and result", { timeout: 20_000 }, () => {
	it("keeps the first of two messages", async () => {
		const second = { status: "failed", code: "fault_injected" };
		const handle = start("replyTwice", request({ first: SUCCESS, second }));

		expect(await result(handle)).toEqual(SUCCESS);
		await ended(handle);
	});

	it("cancels a thread in a synchronous loop", async () => {
		const ready = new Int32Array(new SharedArrayBuffer(4));
		const handle = start("busy", request({ busyMs: LONG_BUSY_MS, ready }));
		// Só cancela depois do aviso da thread de que já está no laço.
		await waitForSignal(ready);
		handle.cancel();

		expect(await result(handle)).toEqual(CANCELED);
		await ended(handle);
	});

	it("ignores cancel after a result and a second cancel", async () => {
		const done = start("echo", request(SUCCESS));
		expect(await result(done)).toEqual(SUCCESS);
		done.cancel();
		expect(await result(done)).toEqual(SUCCESS);

		const twice = start("busy", request({ busyMs: LONG_BUSY_MS }));
		twice.cancel();
		twice.cancel();
		expect(await result(twice)).toEqual(CANCELED);
		await ended(twice);
	});

	it("resolves result without waiting for the thread to end", async () => {
		const handle = start(
			"busy",
			request({ busyMs: LONG_BUSY_MS, reply: SUCCESS }),
		);
		let threadEnded = false;
		void handle.ended.then(() => {
			threadEnded = true;
		});

		expect(await result(handle)).toEqual(SUCCESS);
		// A thread ainda está no laço quando o resultado chega...
		expect(threadEnded).toBe(false);
		// ...e o desfecho a encerra, muito antes dos 60 s.
		await ended(handle);
	});
});

describe("isolation", { timeout: 20_000 }, () => {
	const FICTITIOUS_VARIABLE = "FLOWOPS_TEST_FICTITIOUS_VARIABLE";
	afterEach(() => {
		delete process.env[FICTITIOUS_VARIABLE];
	});

	it("gives the thread an empty environment and no command line options", async () => {
		process.env[FICTITIOUS_VARIABLE] = "fictitious-value";
		const handle = start("env", request(null));

		expect(await result(handle)).toEqual({
			status: "succeeded",
			output: { envKeys: [], execArgv: [] },
		});
	});

	it("is not affected by changes to the request after startStep", async () => {
		const input = { order: { id: "ord_001" } };
		const req = request(input, {
			node: {
				id: "m",
				type: "transform",
				config: { mapping: { orderId: { path: "order.id" } } },
			},
		});
		const handle = start("step", req);
		input.order.id = "ord_changed";
		req.attempt = 0;

		expect(await result(handle)).toEqual({
			status: "succeeded",
			output: { orderId: "ord_001" },
		});
	});
});
