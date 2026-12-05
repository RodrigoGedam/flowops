import { describe, expect, it } from "vitest";
import type { JsonValue, TransformConfig } from "../graph/types.js";
import { readJson, validateGraph } from "../index.js";
import type { PathContext } from "./path.js";
import { executeTransform } from "./transform.js";

const input = {
	order: {
		id: "ord_001",
		total_cents: 50001,
		coupon: null,
		items: [{ sku: "A1" }],
	},
	customer: { tags: ["vip", "br"], name: "Cliente Teste", code: "50001" },
} satisfies JsonValue;

const context: PathContext = { input, stepOutputs: new Map() };

function mappingFromGraph(fields: string): TransformConfig {
	const graph = readJson(
		'{"schemaVersion":1,"nodes":[{"id":"t","type":"manual_trigger","config":{}},' +
			'{"id":"m","type":"transform","config":{"mapping":{' +
			fields +
			"}}}]," +
			'"edges":[{"id":"e","source":"t","target":"m"}]}',
		{ mode: "document", maxDepth: 38 },
	);
	if (!graph.ok) throw new Error("Expected readable graph");
	const validated = validateGraph(graph.node, {
		faultInjectionEnabled: false,
	});
	if (!validated.ok) throw new Error("Expected valid graph");
	const node = validated.graph.nodes[1];
	if (node?.type !== "transform") throw new Error("Expected transform node");
	return node.config;
}

describe("executeTransform", () => {
	it.each<[string, TransformConfig["mapping"], JsonValue]>([
		[
			"T01 distinguishes paths from literals",
			{ a: { path: "order.id" }, b: { value: "order.id" } },
			{ a: "ord_001", b: "order.id" },
		],
		[
			"T02 preserves a path-shaped literal",
			{ a: { value: { path: "order.id" } } },
			{ a: { path: "order.id" } },
		],
		[
			"T03 preserves arrays and null",
			{ i: { path: "order.items" }, c: { path: "order.coupon" } },
			{ i: [{ sku: "A1" }], c: null },
		],
		[
			"T05 emits only mapped fields",
			{ orderId: { path: "order.id" } },
			{ orderId: "ord_001" },
		],
		[
			"copies an object from the input",
			{ order: { path: "order" } },
			{ order: input.order },
		],
	])("%s", (_name, mapping, output) => {
		expect(executeTransform({ mapping }, context)).toEqual({
			status: "succeeded",
			output,
		});
	});

	it("T04 reports the missing path without partial output", () => {
		const mapping = {
			a: { path: "order.id" },
			d: { path: "order.discount" },
		};
		expect(executeTransform({ mapping }, context)).toEqual({
			status: "failed",
			code: "transform_path_missing",
			field: "d",
			path: "order.discount",
		});
	});

	it("reports the first missing field with its path", () => {
		const mapping = {
			first: { path: "order.discount" },
			last: { path: "order.shipping" },
		};
		expect(executeTransform({ mapping }, context)).toEqual({
			status: "failed",
			code: "transform_path_missing",
			field: "first",
			path: "order.discount",
		});
	});

	it.each([
		['"10":{"path":"order.shipping"},"2":{"path":"order.discount"}', "2"],
		['"b":{"path":"order.discount"},"a":{"path":"order.shipping"}', "b"],
	])(
		"uses the enumeration order of the typed mapping for %s",
		(fields, field) => {
			expect(executeTransform(mappingFromGraph(fields), context)).toEqual(
				{
					status: "failed",
					code: "transform_path_missing",
					field,
					path: "order.discount",
				},
			);
		},
	);
});
