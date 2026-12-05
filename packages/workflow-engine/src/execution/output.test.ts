import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../graph/types.js";
import { exceedsCompactSize, exceedsDepth } from "./json-metrics.js";
import { checkOutput } from "./output.js";

describe("output metrics", () => {
	it.each<JsonValue>([null, 42, true, "text"])(
		"counts %j as depth zero",
		(value) => {
			expect(exceedsDepth(value, 0)).toBe(false);
		},
	);

	it.each<[JsonValue, number]>([
		[[], 1],
		[[[1]], 2],
		[{ empty: {} }, 2],
	])("counts containers in %j", (value, depth) => {
		expect(exceedsDepth(value, depth - 1)).toBe(true);
		expect(exceedsDepth(value, depth)).toBe(false);
	});

	it("handles a deeply nested value without serializing it", () => {
		let output: JsonValue = null;
		for (let index = 0; index < 20_000; index++) output = [output];

		expect(checkOutput(output)).toEqual({
			status: "failed",
			code: "output_too_deep",
		});
	});

	it.each<[JsonValue]>([
		[null],
		[-0],
		[1e-20],
		[true],
		[[]],
		[{}],
		[[false, {}, [], "é😀"]],
		[{ 'k"\\\t': ["\u0000\n\ud800", { "é😀": 42 }], second: "\r\b\f" }],
	])("matches the compact UTF-8 size of %j", (value) => {
		const bytes = Buffer.byteLength(JSON.stringify(value));
		expect(exceedsCompactSize(value, bytes - 1)).toBe(true);
		expect(exceedsCompactSize(value, bytes)).toBe(false);
	});
});

describe("checkOutput", () => {
	it.each<[JsonValue]>([
		[{ key: ["\ud800"] }],
		[{ "bad\udc00": true }],
		[{ "bad\u0000": null }],
	])("rejects invalid Unicode in %j", (value) => {
		expect(checkOutput(value)).toEqual({
			status: "failed",
			code: "output_unicode_invalid",
		});
	});

	it("accepts a valid surrogate pair in a key and a value", () => {
		const output = { "😀": ["😀"] };
		expect(checkOutput(output)).toEqual({ status: "succeeded", output });
	});

	it("creates own properties when cloning nested __proto__ keys", () => {
		const result = checkOutput([{ ["__proto__"]: { safe: true } }]);
		expect(result).toEqual({
			status: "succeeded",
			output: [{ ["__proto__"]: { safe: true } }],
		});
		if (result.status !== "succeeded" || !Array.isArray(result.output))
			throw new Error("Expected an array output");
		const item = result.output[0];
		expect(Object.hasOwn(item as object, "__proto__")).toBe(true);
		expect(Object.getPrototypeOf(item as object)).toBe(Object.prototype);
	});
});
