import { expect, it } from "vitest";
import { readJson, validateGraphStructure } from "../index.js";

const trigger = { id: "t", type: "manual_trigger", config: {} };
const G1 = {
	nodes: [
		trigger,
		{
			id: "is_priority",
			type: "condition",
			config: { path: "order.total_cents", operator: ">", value: 50000 },
		},
		{
			id: "set_priority",
			type: "transform",
			config: {
				mapping: {
					orderId: { path: "order.id" },
					priority: { value: "high" },
				},
			},
		},
	],
	edges: [
		{ id: "e1", source: "t", target: "is_priority" },
		{
			id: "e2",
			source: "is_priority",
			target: "set_priority",
			sourceOutput: "true",
		},
	],
};
const G2 = {
	nodes: [
		trigger,
		{
			id: "flaky",
			type: "fault_injection",
			config: { fail_first_n_attempts: 2 },
		},
		{
			id: "after",
			type: "transform",
			config: { mapping: { status: { value: "ok" } } },
		},
	],
	edges: [
		{ id: "e1", source: "t", target: "flaky" },
		{ id: "e2", source: "flaky", target: "after" },
	],
};
const G3 = {
	nodes: [
		trigger,
		{
			id: "c",
			type: "condition",
			config: {
				any: [
					{ path: "order.total_cents", operator: ">", value: 50000 },
					{
						path: "customer.tags",
						operator: "contains",
						value: "vip",
					},
				],
			},
		},
		{
			id: "high",
			type: "transform",
			config: { mapping: { orderId: { path: "order.id" } } },
		},
		{
			id: "normal",
			type: "transform",
			config: { mapping: { priority: { value: "normal" } } },
		},
		{
			id: "summary",
			type: "transform",
			config: {
				mapping: {
					ref: { path: "$steps.high.orderId" },
					matched: { path: "$steps.c.result" },
				},
			},
		},
	],
	edges: [
		{ id: "e1", source: "t", target: "c" },
		{ id: "e2", source: "c", target: "high", sourceOutput: "true" },
		{ id: "e3", source: "c", target: "normal", sourceOutput: "false" },
		{ id: "e4", source: "high", target: "summary" },
	],
};
const g1SharedId = {
	...G1,
	edges: G1.edges.map((connection) =>
		connection.id === "e1" ? { ...connection, id: "t" } : connection,
	),
};

it.each([
	["G1", G1],
	["G2", G2],
	["G3", G3],
	["G1 with shared node and edge ID (ENG-G02)", g1SharedId],
] as const)(
	"accepts %s and returns the typed graph",
	(_name, { nodes, edges }) => {
		const source = JSON.stringify({ schemaVersion: 1, nodes, edges });
		const read = readJson(source, { mode: "document", maxDepth: 38 });
		if (!read.ok || read.node.kind !== "object")
			throw new Error("Expected an object tree");
		const result = validateGraphStructure(read.node, {
			faultInjectionEnabled: true,
		});
		if (!result.ok) throw new Error("Expected a structurally valid graph");
		const { graph } = result;
		expect(graph.schemaVersion).toBe(1);
		expect(graph.edges).toStrictEqual(edges);
		expect(graph.nodes).toStrictEqual(nodes);
	},
);

it("returns V15 for G2 when the fault injection policy is disabled", () => {
	const read = readJson(JSON.stringify({ schemaVersion: 1, ...G2 }), {
		mode: "document",
		maxDepth: 38,
	});
	if (!read.ok) throw new Error("Expected an object tree");
	const result = validateGraphStructure(read.node, {
		faultInjectionEnabled: false,
	});
	if (result.ok) throw new Error("Expected a graph validation error");
	expect(
		result.errors.map(({ detail, ...error }) => {
			expect(detail).toEqual(expect.any(String));
			return error;
		}),
	).toStrictEqual([
		{
			ruleId: "ENG-V15",
			code: "fault_injection_disabled",
			nodeId: "flaky",
		},
	]);
});
