import { performance } from "node:perf_hooks";
import { executeStep, type ExecuteStepContext } from "@flowops/workflow-engine";
import { beforeAll, describe, expect, it } from "vitest";
import { distUrl, requireDist, withDeadline } from "./testing/support.js";

// Testes no código COMPILADO e com o relógio real: o startStep vem do dist/, como o
// processo do worker vai usá-lo.
const EXECUTOR = "executor.js";
const BUSY_THREAD = "testing/busy-thread.js";

type ExecutorModule = typeof import("./executor.js");
let startStep: ExecutorModule["startStep"];

beforeAll(async () => {
	requireDist(EXECUTOR, "step-thread.js", BUSY_THREAD);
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
				const elapsed = performance.now() - startedAt;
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
				// O temporizador do loop principal disparou durante toda a espera.
				expect(ticks.length).toBeGreaterThanOrEqual(50);
				const gaps = ticks.slice(1).map((tick, i) => tick - ticks[i]!);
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
});
