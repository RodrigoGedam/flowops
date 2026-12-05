import { expect, it } from "vitest";
import {
	createExecutionPlan,
	planStepSuccess,
	planTerminalFailure,
	readJson,
	validateGraph,
	type GraphNode,
	type JsonValue,
	type StructuralGraph,
} from "../index.js";

const trigger: GraphNode = { id: "t", type: "manual_trigger", config: {} };
const g1: StructuralGraph = {
	schemaVersion: 1,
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

const g3: StructuralGraph = {
	schemaVersion: 1,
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

function validated(graph: StructuralGraph): StructuralGraph {
	const read = readJson(JSON.stringify(graph), {
		mode: "document",
		maxDepth: 38,
	});
	if (!read.ok) throw new Error("Expected valid JSON");
	const result = validateGraph(read.node, { faultInjectionEnabled: true });
	if (!result.ok) throw new Error("Expected a valid graph");
	return result.graph;
}

function chain(ids: string[]): StructuralGraph {
	return {
		schemaVersion: 1,
		nodes: [
			trigger,
			...ids.map((id): GraphNode => ({
				id,
				type: "transform",
				config: { mapping: { value: { value: true } } },
			})),
		],
		edges: ids.map((target, index) => ({
			id: "e" + index,
			source: ids[index - 1] ?? "t",
			target,
		})),
	};
}

it("C17 finishes G1 when false has no connection", () => {
	const plan = createExecutionPlan(validated(g1));
	expect(plan.root).toBe("t");
	expect(
		planStepSuccess(plan, "is_priority", { result: false }),
	).toStrictEqual({
		next: null,
		skipped: [{ nodeId: "set_priority", reason: "branch_not_taken" }],
		execution: "succeeded",
	});
});

it("G1 follows true and finishes only at the leaf", () => {
	const plan = createExecutionPlan(validated(g1));
	expect(planStepSuccess(plan, "t", {})).toStrictEqual({
		next: "is_priority",
		skipped: [],
		execution: "running",
	});
	expect(
		planStepSuccess(plan, "is_priority", { result: true }),
	).toStrictEqual({
		next: "set_priority",
		skipped: [],
		execution: "running",
	});
	expect(planStepSuccess(plan, "set_priority", {})).toStrictEqual({
		next: null,
		skipped: [],
		execution: "succeeded",
	});
});

it("S09 skips the whole unchosen G3 subtree", () => {
	const plan = createExecutionPlan(validated(g3));
	expect(planStepSuccess(plan, "c", { result: false })).toStrictEqual({
		next: "normal",
		skipped: [
			{ nodeId: "high", reason: "branch_not_taken" },
			{ nodeId: "summary", reason: "branch_not_taken" },
		],
		execution: "running",
	});
});

it("S10 skips only the descendants of the failed second node in a four-node chain", () => {
	const plan = createExecutionPlan(validated(chain(["second", "a", "Z"])));
	expect(planTerminalFailure(plan, "second")).toStrictEqual({
		skipped: [
			{ nodeId: "Z", reason: "upstream_failed" },
			{ nodeId: "a", reason: "upstream_failed" },
		],
		execution: "failed",
	});
});

it("plans a 50-node chain up to its leaf and skips all 49 descendants of the root", () => {
	const ids = Array.from(
		{ length: 49 },
		(_, index) => "n" + String(index + 1).padStart(2, "0"),
	);
	const plan = createExecutionPlan(validated(chain(ids)));
	expect(planStepSuccess(plan, "n48", {}).next).toBe("n49");
	expect(planStepSuccess(plan, "n49", {}).execution).toBe("succeeded");
	expect(
		planTerminalFailure(plan, "t").skipped.map(({ nodeId }) => nodeId),
	).toStrictEqual(ids);
});

it("G09 preserves the root, skipped order and decisions when nodes and edges are inverted", () => {
	const plan = createExecutionPlan(validated(g3));
	const reversed = createExecutionPlan(
		validated({
			...g3,
			nodes: g3.nodes.toReversed(),
			edges: g3.edges.toReversed(),
		}),
	);
	expect(reversed.root).toBe("t");
	expect(planTerminalFailure(reversed, "c")).toStrictEqual(
		planTerminalFailure(plan, "c"),
	);
	expect(planStepSuccess(reversed, "c", { result: false })).toStrictEqual(
		planStepSuccess(plan, "c", { result: false }),
	);
});

it.each([
	[
		{ ...g1, edges: [{ id: "e1", source: "t", target: "ghost" }] },
		/Unknown edge endpoint/,
	],
	[{ ...g1, edges: g1.edges.slice(1) }, /single manual trigger root/],
	[
		{
			...g1,
			edges: [
				...g1.edges,
				{ id: "copy", source: "t", target: "is_priority" },
			],
		},
		/Duplicate connection/,
	],
])("rejects a broken graph guarantee %#", (graph, message) => {
	expect(() => createExecutionPlan(graph)).toThrow(message);
});

it("rejects a cycle disconnected from the trigger", () => {
	const { nodes } = chain(["a", "b"]);
	const graph: StructuralGraph = {
		schemaVersion: 1,
		nodes,
		edges: [
			{ id: "e1", source: "a", target: "b" },
			{ id: "e2", source: "b", target: "a" },
		],
	};
	expect(() => createExecutionPlan(graph)).toThrow(/Unreachable node/);
});

it.each<JsonValue>([null, {}, { result: "false" }, { result: 0 }])(
	"rejects a condition output without a boolean result: %j",
	(output) => {
		const plan = createExecutionPlan(validated(g1));
		expect(() => planStepSuccess(plan, "is_priority", output)).toThrow(
			Error,
		);
	},
);
