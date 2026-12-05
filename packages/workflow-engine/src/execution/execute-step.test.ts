import { describe, expect, it } from "vitest";
import {
	executeStep,
	isRetryableStepError,
	type ExecuteStepContext,
	type GraphNode,
	type JsonValue,
	type StepErrorCode,
	type TransformConfig,
	type TransformField,
} from "../index.js";

const exampleInput = {
	order: {
		id: "ord_001",
		total_cents: 50001,
		coupon: null,
		items: [{ sku: "A1" }],
	},
	customer: { tags: ["vip", "br"], name: "Cliente Teste", code: "50001" },
} satisfies JsonValue;

function run(
	node: GraphNode,
	options: Partial<Omit<ExecuteStepContext, "node">> = {},
) {
	return executeStep({
		node,
		input: exampleInput,
		stepOutputs: new Map(),
		attempt: 1,
		faultInjectionEnabled: true,
		...options,
	});
}

function transform(mapping: TransformConfig["mapping"], id = "m"): GraphNode {
	return { id, type: "transform", config: { mapping } };
}

function nest(value: JsonValue, arrays: number): JsonValue {
	for (let depth = 0; depth < arrays; depth++) value = [value];
	return value;
}

describe("executeStep", () => {
	const trigger = { id: "t", type: "manual_trigger", config: {} } as const;
	const condition = {
		id: "is_priority",
		type: "condition",
		config: { path: "order.total_cents", operator: ">", value: 50000 },
	} as const;

	it.each<[JsonValue]>([[exampleInput], [null], [[42]], ["\0"]])(
		"G04 returns an empty object for input %j",
		(input) => {
			expect(run(trigger, { input })).toEqual({
				status: "succeeded",
				output: {},
			});
		},
	);

	it.each([
		[50001, true],
		[50000, false],
	] as const)(
		"C17 evaluates the G1 condition for %i",
		(totalCents, result) => {
			const input = {
				...exampleInput,
				order: { ...exampleInput.order, total_cents: totalCents },
			};
			expect(run(condition, { input })).toEqual({
				status: "succeeded",
				output: { result },
			});
		},
	);

	it("T04 exposes only the missing field and its configured path", () => {
		expect(
			run(
				transform({
					a: { path: "order.id" },
					d: { path: "order.discount" },
				}),
			),
		).toEqual({
			status: "failed",
			code: "transform_path_missing",
			field: "d",
			path: "order.discount",
		});
	});

	it("T06 accepts exactly 65,536 bytes", () => {
		const blob = "a".repeat(65_525);
		const node = transform({ blob: { path: "blob" } });
		expect(run(node, { input: { ...exampleInput, blob } })).toEqual({
			status: "succeeded",
			output: { blob },
		});
	});

	it("T06 rejects 65,537 ASCII bytes", () => {
		const node = transform({ blob: { path: "blob" } });
		const input = { ...exampleInput, blob: "a".repeat(65_526) };
		expect(run(node, { input })).toEqual({
			status: "failed",
			code: "output_too_large",
		});
	});

	it("T07 rejects a multibyte output above the byte limit", () => {
		const node = transform({ blob: { path: "blob" } });
		const input = { ...exampleInput, blob: "é".repeat(32_763) };
		expect(run(node, { input })).toEqual({
			status: "failed",
			code: "output_too_large",
		});
	});

	it("T08 rejects a value with U+0000", () => {
		const node = transform({ k: { path: "note" } });
		const input = { ...exampleInput, note: "x\u0000y" };
		expect(run(node, { input })).toEqual({
			status: "failed",
			code: "output_unicode_invalid",
		});
	});

	it("T09 allows depth 32 and rejects wrapping the whole previous output", () => {
		const value = nest(1, 31);
		const a = run(transform({ k: { value } }, "a"));
		expect(a).toEqual({ status: "succeeded", output: { k: value } });
		if (a.status !== "succeeded") throw new Error("Expected output from a");

		const b = transform({ k: { path: "$steps.a" } }, "b");
		const stepOutputs = new Map([["a", a.output]]);
		expect(run(b, { stepOutputs })).toEqual({
			status: "failed",
			code: "output_too_deep",
		});
	});

	it("reports excessive depth before excessive size", () => {
		const input = { ...exampleInput, blob: nest("a".repeat(65_526), 32) };
		const node = transform({ blob: { path: "blob" } });
		expect(run(node, { input })).toEqual({
			status: "failed",
			code: "output_too_deep",
		});
	});

	it("reports excessive size before invalid Unicode", () => {
		const input = { ...exampleInput, blob: "a".repeat(65_526) + "\0" };
		const node = transform({ blob: { path: "blob" } });
		expect(run(node, { input })).toEqual({
			status: "failed",
			code: "output_too_large",
		});
	});

	it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
		"rejects attempt %j with RangeError",
		(attempt) => {
			expect(() => run(trigger, { attempt })).toThrow(RangeError);
		},
	);

	it("accepts the largest safe integer as the attempt", () => {
		expect(run(trigger, { attempt: Number.MAX_SAFE_INTEGER })).toEqual({
			status: "succeeded",
			output: {},
		});
	});

	it.each<[string, TransformField, JsonValue]>([
		["a literal", { value: { safe: true } }, { safe: true }],
		["a path", { path: "order" }, exampleInput.order],
	])("creates an own __proto__ property from %s", (_name, field, value) => {
		const result = run(transform({ ["__proto__"]: field }));
		expect(result).toEqual({
			status: "succeeded",
			output: { ["__proto__"]: value },
		});
		if (
			result.status !== "succeeded" ||
			!result.output ||
			typeof result.output !== "object"
		)
			throw new Error("Expected an object output");
		expect(Object.hasOwn(result.output, "__proto__")).toBe(true);
		expect(Object.getPrototypeOf(result.output)).toBe(Object.prototype);
	});

	it("J15 returns independent copies without changing the arguments", () => {
		const fromInput = { rows: [{ sku: "A1" }] };
		const fromSteps = { rows: [{ sku: "B2" }] };
		const fromConfig = { rows: [{ sku: "C3" }] };
		const context: ExecuteStepContext = {
			node: transform({
				fromInput: { path: "order" },
				fromSteps: { path: "$steps.previous" },
				fromConfig: { value: fromConfig },
			}),
			input: { order: fromInput },
			stepOutputs: new Map([["previous", fromSteps]]),
			attempt: 1,
			faultInjectionEnabled: true,
		};
		const snapshot = structuredClone(context);
		const expected = structuredClone({ fromInput, fromSteps, fromConfig });
		const first = executeStep(context);
		const second = executeStep(context);

		expect(first).toEqual({ status: "succeeded", output: expected });
		expect(second).toEqual(first);
		expect(context).toEqual(snapshot);
		if (first.status !== "succeeded")
			throw new Error("Expected successful output");

		const copy = first.output as typeof expected;
		copy.fromInput.rows.push({ sku: "D4" });
		copy.fromSteps.rows.push({ sku: "E5" });
		copy.fromConfig.rows.push({ sku: "F6" });
		expect(context).toEqual(snapshot);
		expect(second).toEqual({ status: "succeeded", output: expected });
	});
});

describe("fault_injection", () => {
	function fault(n: number): GraphNode {
		return {
			id: "flaky",
			type: "fault_injection",
			config: { fail_first_n_attempts: n },
		};
	}

	it.each([
		[0, 1, false],
		[2, 1, true],
		[2, 2, true],
		[2, 3, false],
		[3, 4, false],
		[4, 4, true],
	] as const)(
		"F02 uses the persisted attempt %i/%i (fails: %s)",
		(n, attempt, fails) => {
			expect(run(fault(n), { attempt })).toEqual(
				fails
					? { status: "failed", code: "fault_injected" }
					: { status: "succeeded", output: {} },
			);
		},
	);

	it.each([
		[0, 1],
		[2, 3],
	])("F07 refuses n=%i and attempt=%i when disabled", (n, attempt) => {
		expect(
			run(fault(n), { attempt, faultInjectionEnabled: false }),
		).toEqual({
			status: "failed",
			code: "fault_injection_disabled",
		});
	});

	it.each<[StepErrorCode, boolean]>([
		["fault_injected", true],
		["fault_injection_disabled", false],
		["transform_path_missing", false],
		["output_too_deep", false],
		["output_too_large", false],
		["output_unicode_invalid", false],
	])("classifies retryability of %s", (code, retryable) => {
		expect(isRetryableStepError(code)).toBe(retryable);
	});
});
