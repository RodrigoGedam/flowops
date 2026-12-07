import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { executeStep, type ExecuteStepContext } from "@flowops/workflow-engine";
import { beforeAll, describe, expect, it } from "vitest";
import { distUrl, requireDist, withDeadline } from "./testing/support.js";

// Testes no código COMPILADO e com o relógio real: o startStep vem do dist/, como o
// processo do worker vai usá-lo.
const EXECUTOR = "executor.js";
const BUSY_THREAD = "testing/busy-thread.js";
const PRINT_RUNNER = "testing/print-runner.js";

type ExecutorModule = typeof import("./executor.js");
let startStep: ExecutorModule["startStep"];

beforeAll(async () => {
	requireDist(
		EXECUTOR,
		"step-thread.js",
		BUSY_THREAD,
		PRINT_RUNNER,
		"testing/print-thread.js",
	);
	({ startStep } = (await import(distUrl(EXECUTOR).href)) as ExecutorModule);
});

function request(
	overrides: Partial<ExecuteStepContext> = {},
): ExecuteStepContext {
	return {
		node: { id: "t", type: "manual_trigger", config: {} },
		input: { order: { id: "ord_001" } },
		stepOutputs: new Map(),
		attempt: 1,
		faultInjectionEnabled: false,
		...overrides,
	};
}

describe("startStep from dist", () => {
	// O único teste que espera os 10 s reais (ENG-J16).
	it(
		"times out a 31 s synchronous step at 10 s while the main loop keeps running",
		{ timeout: 30_000 },
		async () => {
			const ticks: number[] = [];
			const interval = setInterval(
				() => ticks.push(performance.now()),
				100,
			);
			const startedAt = performance.now();
			const handle = startStep(request({ input: { busyMs: 31_000 } }), {
				threadFile: distUrl(BUSY_THREAD),
			});
			try {
				const outcome = await withDeadline(
					handle.result,
					20_000,
					"result",
				);
				const resultAt = performance.now();
				const elapsed = resultAt - startedAt;
				await withDeadline(
					handle.ended,
					5_000,
					"ended after the timeout",
				);
				const endedAfter = performance.now() - startedAt;
				clearInterval(interval);

				expect(outcome).toEqual({
					status: "failed",
					code: "step_timeout",
				});
				expect(elapsed).toBeGreaterThanOrEqual(10_000);
				expect(elapsed).toBeLessThan(15_000);
				expect(endedAfter).toBeLessThan(20_000);
				// O temporizador do loop principal disparou durante toda a espera: do
				// início ao primeiro tique, entre os tiques e do último tique ao resultado.
				const before = ticks.filter((tick) => tick <= resultAt);
				expect(before.length).toBeGreaterThanOrEqual(50);
				const points = [startedAt, ...before, resultAt];
				const gaps = points
					.slice(1)
					.map((point, i) => point - points[i]!);
				expect(Math.max(...gaps)).toBeLessThan(1_000);
			} finally {
				clearInterval(interval);
				handle.cancel();
				await withDeadline(handle.ended, 10_000, "ended");
			}
		},
	);

	it("runs a real step without options", { timeout: 20_000 }, async () => {
		const req = request({
			node: {
				id: "m",
				type: "transform",
				config: { mapping: { orderId: { path: "order.id" } } },
			},
		});
		const handle = startStep(req);
		try {
			expect(await withDeadline(handle.result, 10_000, "result")).toEqual(
				executeStep(req),
			);
			expect(executeStep(req)).toEqual({
				status: "succeeded",
				output: { orderId: "ord_001" },
			});
		} finally {
			handle.cancel();
			await withDeadline(handle.ended, 10_000, "ended");
		}
	});

	// FLOW-25A-01: num processo filho, para capturar a saída inteira do processo, que
	// é onde a saída da thread apareceria sem `stdout: true` e `stderr: true`.
	it(
		"keeps what the thread prints out of the process output",
		{ timeout: 20_000 },
		async () => {
			const child = spawn(
				process.execPath,
				[fileURLToPath(distUrl(PRINT_RUNNER))],
				{
					stdio: ["ignore", "pipe", "pipe"],
				},
			);
			let output = "";
			for (const stream of [child.stdout, child.stderr]) {
				stream.setEncoding("utf8");
				stream.on("data", (chunk: string) => {
					output += chunk;
				});
			}
			// "close" só dispara depois que stdout e stderr terminam: a saída está completa.
			const closed = new Promise<number | null>((resolve, reject) => {
				child.once("error", reject);
				child.once("close", resolve);
			});
			try {
				expect(await withDeadline(closed, 15_000, "child exit")).toBe(
					0,
				);
				expect(output).toContain(
					'RESULT {"status":"failed","code":"step_internal_error"}',
				);
				expect(output).not.toContain("FICTITIOUS");
			} finally {
				if (child.exitCode === null && child.signalCode === null)
					child.kill("SIGKILL");
			}
		},
	);
});
