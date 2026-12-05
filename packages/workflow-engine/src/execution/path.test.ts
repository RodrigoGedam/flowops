import { describe, expect, it } from "vitest";
import { resolvePath, type JsonValue, type PathResolution } from "../index.js";

const input = {
	order: {
		id: "ord_001",
		total_cents: 50001,
		coupon: null,
		items: [{ sku: "A1" }],
	},
	customer: { tags: ["vip", "br"], name: "Cliente Teste", code: "50001" },
};

const stepOutputs = new Map<string, JsonValue>([
	["c", { result: true }],
	["t", {}],
]);

const absent = { present: false } as const;

describe("resolvePath", () => {
	it.each<[string, PathResolution]>([
		["order.total_cents", { present: true, value: 50001 }],
		["order..id", absent],
		["order.items[0]", absent],
		["$.order", absent],
		["order.items.0.sku", { present: true, value: "A1" }],
		["order.constructor", absent],
		["order.items.length", absent],
		["order.items.01", absent],
		["order.id.x", absent],
		["order.id.length", absent],
		["order.id.0", absent],
		["order.items.5", absent],
		["order.coupon", { present: true, value: null }],
		["order.coupon.x", absent],
		["order.discount", absent],
		["$steps.c.result", { present: true, value: true }],
		["$steps.t", { present: true, value: {} }],
		["$steps.t.x", absent],
		["$steps.ghost", absent],
		["steps.c.result", absent],
	])("resolves %s", (path, expected) => {
		expect(resolvePath(path, { input, stepOutputs })).toEqual(expected);
	});

	it("reads steps without the dollar prefix from the input", () => {
		const input = { steps: { c: { result: false } } };
		expect(resolvePath("steps.c.result", { input, stepOutputs })).toEqual({
			present: true,
			value: false,
		});
	});

	it.each(["__proto__", "constructor", "toString"])(
		"ignores inherited %s",
		(path) => {
			expect(resolvePath(path, { input: {}, stepOutputs })).toEqual(
				absent,
			);
		},
	);

	it("reads an own __proto__ key on an object with a null prototype", () => {
		const input = { ["__proto__"]: { value: "own" } };
		Object.setPrototypeOf(input, null);
		expect(resolvePath("__proto__.value", { input, stepOutputs })).toEqual({
			present: true,
			value: "own",
		});
	});

	it.each(["", "a b", "café", "a\n", "$steps", "$steps."])(
		"rejects invalid path %j even when the input has that key",
		(path) => {
			expect(
				resolvePath(path, { input: { [path]: 1 }, stepOutputs }),
			).toEqual(absent);
		},
	);

	it("rejects a step ID longer than 64 characters even when it has an output", () => {
		const id = "a".repeat(65);
		expect(
			resolvePath(`$steps.${id}`, {
				input,
				stepOutputs: new Map([[id, 1]]),
			}),
		).toEqual(absent);
	});

	it("rejects 01 when index 1 exists", () => {
		const input = { items: ["first", "second"] };
		expect(resolvePath("items.01", { input, stepOutputs })).toEqual(absent);
	});

	it("resolves a path of 1,000 segments", () => {
		const segments = Array.from({ length: 1_000 }, () => "child");
		let input: JsonValue = "leaf";
		for (const segment of segments) input = { [segment]: input };
		expect(resolvePath(segments.join("."), { input, stepOutputs })).toEqual(
			{
				present: true,
				value: "leaf",
			},
		);
	});
});
