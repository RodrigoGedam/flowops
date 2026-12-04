import { describe, expect, it } from "vitest";
import type { GraphStructureOptions } from "../graph/limits.js";
import { readJson } from "../reader/reader.js";
import { validateGraph } from "./validate.js";

const trigger = (id = "t") => ({ id, type: "manual_trigger", config: {} });
const step = (id: string, source: { value: number } | { path: string }) => ({
	id,
	type: "transform",
	config: { mapping: { k: source } },
});
const transform = (id: string) => step(id, { value: 1 });
const condition = (id: string) => ({
	id,
	type: "condition",
	config: { path: "a", operator: "exists", value: true },
});
const edge = (
	id: string,
	source: string,
	target: string,
	sourceOutput?: string,
) => ({
	id,
	source,
	target,
	...(sourceOutput === undefined ? {} : { sourceOutput }),
});

function validate(
	nodes: unknown[],
	edges: unknown[] = [],
	options?: Partial<GraphStructureOptions>,
) {
	const parsed = readJson(
		JSON.stringify({ schemaVersion: 1, nodes, edges }),
		{ mode: "document", maxDepth: 38 },
	);
	if (!parsed.ok) throw new Error("Expected a graph accepted by the reader");
	return validateGraph(parsed.node, {
		faultInjectionEnabled: true,
		...options,
	});
}

function errors(
	nodes: unknown[],
	edges: unknown[] = [],
	options?: Partial<GraphStructureOptions>,
) {
	const result = validate(nodes, edges, options);
	if (result.ok) throw new Error("Expected a graph validation error");
	return result.errors.map(({ detail, ...error }) => {
		expect(detail).toEqual(expect.any(String));
		return error;
	});
}

const v19 = (nodeId: string, edgeId: string) => ({
	ruleId: "ENG-V19",
	code: "output_already_connected",
	nodeId,
	edgeId,
});
const v20 = (location: { nodeId: string; edgeId: string }) => ({
	ruleId: "ENG-V20",
	code: "root_missing",
	...location,
});
const v20Nodes = {
	ruleId: "ENG-V20",
	code: "root_missing",
	pointer: "/nodes",
};
const v21 = (nodeId: string) => ({
	ruleId: "ENG-V21",
	code: "root_not_manual_trigger",
	nodeId,
});
const v22 = (nodeId: string) => ({
	ruleId: "ENG-V22",
	code: "multiple_roots",
	nodeId,
});
const v23 = (nodeId: string, edgeId: string) => ({
	ruleId: "ENG-V23",
	code: "join_not_allowed",
	nodeId,
	edgeId,
});
const v24 = (nodeId: string, edgeId: string) => ({
	ruleId: "ENG-V24",
	code: "graph_cycle",
	nodeId,
	edgeId,
});
const v25 = (nodeId: string) => ({
	ruleId: "ENG-V25",
	code: "unreachable_node",
	nodeId,
});
const v09 = { ruleId: "ENG-V09", code: "unknown_node_type", nodeId: "x" };

describe("ENG-V19", () => {
	it("reports the second and each later connection of the same output", () => {
		expect(
			errors(
				[trigger(), transform("a"), transform("b"), transform("c")],
				[
					edge("e1", "t", "a"),
					edge("e2", "t", "b"),
					edge("e3", "t", "c"),
				],
			),
		).toStrictEqual([v19("t", "e2"), v19("t", "e3")]);
	});

	it("treats each condition branch as its own output", () => {
		const nodes = [
			trigger(),
			condition("c"),
			transform("a"),
			transform("b"),
			transform("d"),
		];
		const branches = [
			edge("e1", "t", "c"),
			edge("e2", "c", "a", "true"),
			edge("e3", "c", "b", "false"),
		];
		expect(
			validate(nodes.slice(0, 4), branches).ok,
			"one connection per branch",
		).toBe(true);
		expect(
			errors(nodes, [...branches, edge("e4", "c", "d", "false")]),
		).toStrictEqual([v19("c", "e4")]);
	});

	it("keeps an absent sourceOutput as a value of its own", () => {
		// Os pares são diferentes: só a V18 recusa a saída nomeada do transform.
		expect(
			errors(
				[trigger(), transform("a"), transform("b"), transform("d")],
				[
					edge("e1", "t", "a"),
					edge("e2", "a", "b"),
					edge("e3", "a", "d", "true"),
				],
			),
		).toStrictEqual([
			{
				ruleId: "ENG-V18",
				code: "unexpected_source_output",
				edgeId: "e3",
			},
		]);
	});
});

describe("ENG-V20 to ENG-V22", () => {
	it("V20 points to the only trigger and the first connection into it", () => {
		expect(
			errors(
				[trigger(), transform("a")],
				[edge("e1", "t", "a"), edge("e2", "a", "t")],
			),
		).toStrictEqual([v20({ nodeId: "t", edgeId: "e2" }), v24("t", "e2")]);
	});

	it("V20 points to /nodes for an empty graph", () => {
		expect(errors([])).toStrictEqual([v20Nodes]);
	});

	it("V20 points to /nodes without exactly one trigger", () => {
		expect(
			errors(
				[transform("a"), transform("b")],
				[edge("e1", "a", "b"), edge("e2", "b", "a")],
			),
		).toStrictEqual([v20Nodes, v24("a", "e2")]);
		expect(
			errors(
				[trigger(), trigger("u")],
				[edge("e1", "t", "u"), edge("e2", "u", "t")],
			),
		).toStrictEqual([v20Nodes, v22("u"), v24("t", "e2")]);
	});

	it("V21 reports each root when there is no trigger", () => {
		expect(errors([transform("a"), transform("b")])).toStrictEqual([
			v21("a"),
			v21("b"),
		]);
	});

	it("V21 reports each root when the only trigger has an input", () => {
		expect(
			errors(
				[transform("a"), trigger(), transform("b")],
				[edge("e1", "a", "t")],
			),
		).toStrictEqual([v21("a"), v21("b")]);
	});

	it("V22 reports each trigger from the second, without V21 or V25", () => {
		expect(
			errors([trigger(), transform("a"), trigger("u"), trigger("w")]),
		).toStrictEqual([v22("u"), v22("w")]);
	});

	it("reports a non-trigger root only as V25 beside a valid trigger", () => {
		expect(
			errors(
				[trigger(), transform("a"), transform("b")],
				[edge("e1", "a", "b")],
			),
		).toStrictEqual([v25("a"), v25("b")]);
	});
});

describe("ENG-V23", () => {
	it("reports one error per joined node with its second input", () => {
		expect(
			errors(
				[trigger(), condition("c"), transform("x")],
				[
					edge("e1", "t", "c"),
					edge("e2", "c", "x", "true"),
					edge("e3", "c", "x", "false"),
					edge("e4", "t", "x"),
				],
			),
		).toStrictEqual([v19("t", "e4"), v23("x", "e3")]);
	});
});

describe("ENG-V24 and ENG-V25", () => {
	it("reports a self-loop only as a cycle", () => {
		expect(
			errors([trigger(), transform("a")], [edge("e1", "a", "a")]),
		).toStrictEqual([v24("a", "e1")]);
	});

	it("reports a self-loop and a two-node cycle as one component", () => {
		// Com saídas distintas da condição, nenhuma saída se repete.
		expect(
			errors(
				[trigger(), condition("a"), transform("b")],
				[
					edge("e1", "a", "b", "true"),
					edge("e2", "b", "a"),
					edge("e3", "a", "a", "false"),
				],
			),
		).toStrictEqual([v23("a", "e3"), v24("a", "e3")]);
	});

	it("also reports V19 when that cycle starts at a transform", () => {
		expect(
			errors(
				[trigger(), transform("a"), transform("b")],
				[
					edge("e1", "a", "b"),
					edge("e2", "b", "a"),
					edge("e3", "a", "a"),
				],
			),
		).toStrictEqual([v19("a", "e3"), v23("a", "e3"), v24("a", "e3")]);
	});

	it("reports both branches of a condition looping on itself", () => {
		expect(
			errors(
				[trigger(), condition("c")],
				[edge("e1", "c", "c", "true"), edge("e2", "c", "c", "false")],
			),
		).toStrictEqual([v23("c", "e2"), v24("c", "e2")]);
	});

	it("reports each separate cycle once, with its last internal connection", () => {
		expect(
			errors(
				[
					trigger(),
					transform("a"),
					transform("b"),
					transform("x"),
					transform("y"),
				],
				[
					edge("e1", "a", "b"),
					edge("e2", "b", "a"),
					edge("e3", "x", "y"),
					edge("e4", "y", "x"),
				],
			),
		).toStrictEqual([v24("a", "e2"), v24("x", "e4")]);
	});

	it("does not repeat cycle members as unreachable", () => {
		expect(
			errors(
				[trigger(), transform("x"), transform("a"), transform("b")],
				[edge("e1", "a", "b"), edge("e2", "b", "a")],
			),
		).toStrictEqual([v24("a", "e2"), v25("x")]);
	});

	it("reports nodes after an unreachable cycle, which are not part of it", () => {
		expect(
			errors(
				[trigger(), transform("a"), condition("b"), transform("z")],
				[
					edge("e1", "a", "b"),
					edge("e2", "b", "a", "true"),
					edge("e3", "b", "z", "false"),
				],
			),
		).toStrictEqual([v24("a", "e2"), v25("z")]);
	});

	it("keeps one error for a component made of several loops", () => {
		expect(
			errors(
				[
					trigger(),
					condition("a"),
					condition("b"),
					transform("c"),
					transform("d"),
				],
				[
					edge("e1", "a", "b", "true"),
					edge("e2", "b", "c", "true"),
					edge("e3", "c", "a"),
					edge("e4", "b", "d", "false"),
					edge("e5", "d", "b"),
				],
			),
		).toStrictEqual([v23("b", "e5"), v24("b", "e5")]);
	});
});

describe("ENG-E02", () => {
	const unknown = { id: "x", type: "http", config: {} };

	it("runs topology with an unknown node type", () => {
		expect(errors([trigger(), unknown])).toStrictEqual([v09, v25("x")]);
	});

	it("blocks topology with a connection to a missing node", () => {
		expect(
			errors([trigger(), unknown], [edge("e1", "t", "ghost")]),
		).toStrictEqual([
			v09,
			{ ruleId: "ENG-V10", code: "edge_node_not_found", edgeId: "e1" },
		]);
	});

	it("keeps connections rejected by V17 and V18 in the topology", () => {
		expect(
			errors(
				[trigger(), condition("c"), transform("a")],
				[edge("e1", "t", "c", "true"), edge("e2", "c", "a")],
			),
		).toStrictEqual([
			{
				ruleId: "ENG-V17",
				code: "condition_output_invalid",
				edgeId: "e2",
			},
			{
				ruleId: "ENG-V18",
				code: "unexpected_source_output",
				edgeId: "e1",
			},
		]);
	});

	it("orders by primary entity: node in V23 and connection in V24", () => {
		expect(
			errors(
				[trigger(), condition("c"), transform("a"), transform("b")],
				[
					edge("e1", "t", "c"),
					edge("e2", "c", "a", "true"),
					edge("e3", "c", "b", "false"),
					edge("e4", "a", "b"),
					edge("e5", "b", "a"),
				],
			),
		).toStrictEqual([v23("a", "e5"), v23("b", "e4"), v24("a", "e5")]);
	});

	it("orders V19 by the position of the connection", () => {
		// A origem do erro posterior vem antes em nodes; vale o índice da conexão.
		expect(
			errors(
				[
					trigger(),
					condition("c"),
					transform("a"),
					transform("b"),
					transform("d"),
				],
				[
					edge("e1", "c", "a", "true"),
					edge("e2", "t", "c"),
					edge("e3", "t", "d"),
					edge("e4", "c", "b", "true"),
				],
			),
		).toStrictEqual([v19("t", "e3"), v19("c", "e4")]);
	});
});

describe("ENG-G09", () => {
	const nodes = [
		trigger(),
		{
			id: "is_priority",
			type: "condition",
			config: {
				path: "order.total_cents",
				operator: ">",
				value: 50000,
			},
		},
		{
			id: "set_priority",
			type: "transform",
			config: { mapping: { priority: { value: "high" } } },
		},
	];
	const edges = [
		edge("e1", "t", "is_priority"),
		edge("e2", "is_priority", "set_priority", "true"),
	];
	const byId = <Item extends { id: string }>(items: Item[]) =>
		new Map(items.map((item) => [item.id, item]));

	it("accepts inverted lists with the same nodes and connections", () => {
		const straight = validate(nodes, edges);
		const inverted = validate(nodes.toReversed(), edges.toReversed());
		if (!straight.ok || !inverted.ok) throw new Error("Expected G1 valid");
		expect(byId(inverted.graph.nodes)).toEqual(byId(straight.graph.nodes));
		expect(byId(inverted.graph.edges)).toEqual(byId(straight.graph.edges));
		expect(inverted.graph.nodes).toStrictEqual(nodes.toReversed());
		expect(inverted.graph.edges).toStrictEqual(edges.toReversed());
	});

	it("accepts a graph with only the trigger", () => {
		expect(validate([trigger()])).toStrictEqual({
			ok: true,
			graph: { schemaVersion: 1, nodes: [trigger()], edges: [] },
		});
	});

	it("changes only the error order when connections are missing", () => {
		expect(errors(nodes)).toStrictEqual([
			v25("is_priority"),
			v25("set_priority"),
		]);
		expect(errors(nodes.toReversed())).toStrictEqual([
			v25("set_priority"),
			v25("is_priority"),
		]);
	});

	it("lets a position-based rule choose another connection when inverted", () => {
		const cycle = [trigger(), transform("a"), transform("b")];
		const loop = [edge("e1", "a", "b"), edge("e2", "b", "a")];
		expect(errors(cycle, loop)).toStrictEqual([v24("a", "e2")]);
		expect(errors(cycle.toReversed(), loop.toReversed())).toStrictEqual([
			v24("b", "e1"),
		]);
	});
});

// Os grafos grandes provam que nenhum percurso usa a pilha de chamadas. O timeout folgado
// cobre a leitura e as cinco fases em máquinas lentas de CI.
describe("iterative algorithms", () => {
	const size = 100_000;
	const limits = { maxNodes: size, maxEdges: size };
	const link = (from: number) =>
		edge(`e${from}`, `n${from}`, `n${(from + 1) % size}`);

	it("accepts a chain of 100000 nodes", { timeout: 60_000 }, () => {
		const nodes = Array.from({ length: size }, (_, index) => {
			if (index === 0) return trigger("n0");
			if (index === size - 1)
				return step(`n${index}`, { path: "$steps.n1" });
			return transform(`n${index}`);
		});
		const edges = Array.from({ length: size - 1 }, (_, index) =>
			link(index),
		);
		const result = validate(nodes, edges, limits);
		expect(result.ok).toBe(true);
	});

	it("reports a cycle of 100000 nodes once", { timeout: 60_000 }, () => {
		const nodes = Array.from({ length: size }, (_, index) =>
			index === 0 ? trigger("n0") : transform(`n${index}`),
		);
		const edges = Array.from({ length: size }, (_, index) => link(index));
		expect(errors(nodes, edges, limits)).toStrictEqual([
			v20({ nodeId: "n0", edgeId: "e99999" }),
			v24("n0", "e99999"),
		]);
	});
});
