import { describe, expect, expectTypeOf, it } from "vitest";
import {
	readJson,
	validateGraphStructure,
	type GraphStructureOptions,
	type GraphStructureResult,
	type GraphValidationError,
	type JsonNode,
} from "../index.js";
import { validateDocument } from "./document.js";
import { ValidationErrors } from "./errors.js";
import { validateStructure } from "./structure.js";

const options = { faultInjectionEnabled: true };

const trigger = { id: "t", type: "manual_trigger", config: {} };
const transform = (id: string, value: number) => ({
	id,
	type: "transform",
	config: { mapping: { k: { value } } },
});
const stepA = transform("a", 1);
const stepB = transform("b", 2);
const edge = (id: string, source: string, target: string) => ({
	id,
	source,
	target,
});
const edge1 = edge("e1", "t", "a");
const edge2 = edge("e2", "a", "b");
const graph = (nodes: unknown[], edges: unknown[] = []) => ({
	schemaVersion: 1,
	nodes,
	edges,
});

function read(text: string): JsonNode {
	const result = readJson(text, { mode: "document", maxDepth: 38 });
	if (!result.ok) throw new Error("Invalid JSON test fixture");
	return result.node;
}

function validate(
	input: unknown,
	overrides?: Partial<GraphStructureOptions>,
): GraphStructureResult {
	return validateGraphStructure(read(JSON.stringify(input)), {
		...options,
		...overrides,
	});
}

type ExpectedError = Omit<GraphValidationError, "detail">;

function expectErrors(
	result: GraphStructureResult,
	expected: ExpectedError[],
): void {
	if (result.ok) throw new Error("Expected a structural validation error");
	expect(
		result.errors.map(({ detail, ...error }) => {
			expect(detail).toEqual(expect.any(String));
			return error;
		}),
	).toStrictEqual(expected);
}

describe("graph document", () => {
	it("ENG-V01 points to the missing edges field", () => {
		expectErrors(validate({ schemaVersion: 1, nodes: [trigger] }), [
			{
				ruleId: "ENG-V01",
				code: "graph_schema_invalid",
				pointer: "/edges",
			},
		]);
	});

	it.each([{ input: null }, { input: [] }])(
		"ENG-V01 points to the root for a non-object",
		({ input }) => {
			expectErrors(validate(input), [
				{
					ruleId: "ENG-V01",
					code: "graph_schema_invalid",
					pointer: "",
				},
			]);
		},
	);

	it("ENG-V01 reports fixed fields first, then extras in source order with RFC 6901 escapes", () => {
		const input = read(
			'{"edges":null,"layout":{},"nodes":false,"z~/":0,"2":0,"1":0}',
		);
		expectErrors(
			validateGraphStructure(input, options),
			[
				"/schemaVersion",
				"/nodes",
				"/edges",
				"/layout",
				"/z~0~1",
				"/2",
				"/1",
			].map((pointer) => ({
				ruleId: "ENG-V01",
				code: "graph_schema_invalid",
				pointer,
			})),
		);
	});

	it.each(["1.0000000000000001", "2", "1.0", "1e0"])(
		"ENG-V02 rejects version token %s",
		(token) => {
			const input = read(
				`{"schemaVersion":${token},"nodes":[${JSON.stringify(trigger)}],"edges":[]}`,
			);
			expectErrors(validateGraphStructure(input, options), [
				{
					ruleId: "ENG-V02",
					code: "schema_version_unsupported",
					pointer: "/schemaVersion",
				},
			]);
		},
	);

	it("ENG-P05 accepts only the numeric token 1", () => {
		expect(validate(graph([trigger])).ok).toBe(true);
		expectErrors(validate({ ...graph([trigger]), schemaVersion: "1" }), [
			{
				ruleId: "ENG-V01",
				code: "graph_schema_invalid",
				pointer: "/schemaVersion",
			},
		]);
	});

	it("ENG-P08 rejects layout in the graph", () => {
		expectErrors(validate({ ...graph([trigger]), layout: {} }), [
			{
				ruleId: "ENG-V01",
				code: "graph_schema_invalid",
				pointer: "/layout",
			},
		]);
	});

	it("ENG-E02 stops after phase 1, before limits and structure", () => {
		expectErrors(
			validate(
				{ ...graph([null, null]), schemaVersion: 2 },
				{ maxNodes: 1 },
			),
			[
				{
					ruleId: "ENG-V02",
					code: "schema_version_unsupported",
					pointer: "/schemaVersion",
				},
			],
		);
	});

	it("ENG-V03 points to the first excessive node", () => {
		expectErrors(
			validate(graph([trigger, stepA, stepB], [edge1, edge2]), {
				maxNodes: 2,
			}),
			[{ ruleId: "ENG-V03", code: "too_many_nodes", nodeId: "b" }],
		);
	});

	it("ENG-V04 points to the first excessive edge", () => {
		expectErrors(
			validate(graph([trigger, stepA, stepB], [edge1, edge2]), {
				maxEdges: 1,
			}),
			[{ ruleId: "ENG-V04", code: "too_many_edges", edgeId: "e2" }],
		);
	});

	it("ENG-E02 stops after phase 2, even if nodes and edges would also fail phase 3", () => {
		expectErrors(
			validate(graph([trigger, { id: "bad/id" }], [edge1, null]), {
				maxNodes: 1,
				maxEdges: 1,
			}),
			[
				{
					ruleId: "ENG-V03",
					code: "too_many_nodes",
					pointer: "/nodes/1",
				},
				{
					ruleId: "ENG-V04",
					code: "too_many_edges",
					pointer: "/edges/1",
				},
			],
		);
	});

	it("reports a usable ID in phase 2 even when the excessive entity has another defect", () => {
		expectErrors(
			validate(graph([trigger, { id: "a" }], [edge1, { id: "e2" }]), {
				maxNodes: 1,
				maxEdges: 1,
			}),
			[
				{ ruleId: "ENG-V03", code: "too_many_nodes", nodeId: "a" },
				{ ruleId: "ENG-V04", code: "too_many_edges", edgeId: "e2" },
			],
		);
	});

	it("accepts 50 nodes and rejects 51 by default", () => {
		const nodes = Array.from({ length: 51 }, (_, index) =>
			transform(`n${index + 1}`, 1),
		);
		expect(validate(graph(nodes.slice(0, 50))).ok).toBe(true);
		expectErrors(validate(graph(nodes)), [
			{ ruleId: "ENG-V03", code: "too_many_nodes", nodeId: "n51" },
		]);
	});

	it("accepts 100 edges and rejects 101 by default", () => {
		const nodes = [trigger, stepA];
		const edges = Array.from({ length: 101 }, (_, index) =>
			edge(`e${index + 1}`, "t", "a"),
		);
		expect(validate(graph(nodes, edges.slice(0, 100))).ok).toBe(true);
		expectErrors(validate(graph(nodes, edges)), [
			{ ruleId: "ENG-V04", code: "too_many_edges", edgeId: "e101" },
		]);
	});

	it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
		"throws RangeError for invalid limits (%s) before inspecting the document",
		(limit) => {
			const input = read("null");
			expect(() =>
				validateGraphStructure(input, { ...options, maxNodes: limit }),
			).toThrow(RangeError);
			expect(() =>
				validateGraphStructure(input, { ...options, maxEdges: limit }),
			).toThrow(RangeError);
			expect(() =>
				validateGraphStructure(input, {
					...options,
					maxNodeConfigBytes: limit,
				}),
			).toThrow(RangeError);
		},
	);

	it("requires callers to supply the fault injection policy", () => {
		expectTypeOf(() => {
			// @ts-expect-error The application must choose the fault injection policy.
			return validateGraphStructure(read("null"), {});
		}).returns.toEqualTypeOf<GraphStructureResult>();
	});
});

describe("graph structure", () => {
	it("retains usable nodes and V06-approved edges with their original indices", () => {
		const errors = new ValidationErrors();
		const nodes = [
			null,
			trigger,
			{ id: "m", type: 5 },
			{ ...stepA, type: "http" },
		];
		const document = validateDocument(
			read(
				JSON.stringify(
					graph(nodes, [
						null,
						edge("e1", "t", "a"),
						edge("e2", "a", "ghost"),
					]),
				),
			),
			errors,
		);
		if (!document) throw new Error("Expected a valid graph document");
		expect(validateStructure(document, errors)).toMatchObject({
			nodes: [
				{
					index: 1,
					id: "t",
					rawType: { value: "manual_trigger" },
					failedRule: undefined,
				},
				{
					index: 2,
					id: "m",
					rawType: { value: 5 },
					failedRule: "ENG-V05",
				},
				{
					index: 3,
					id: "a",
					rawType: { value: "http" },
					failedRule: "ENG-V09",
				},
			],
			edges: [
				{ index: 1, id: "e1", source: "t", target: "a" },
				{ index: 2, id: "e2", source: "a", target: "ghost" },
			],
		});
	});

	it("ENG-V05 rejects missing config and retains the usable ID", () => {
		expectErrors(
			validate(graph([trigger, { id: "a", type: "transform" }], [edge1])),
			[
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "a",
					pointer: "/nodes/1",
				},
			],
		);
	});

	it("ENG-V05 skips V09 if type is unknown and config is missing", () => {
		expectErrors(validate(graph([trigger, { id: "x", type: "http" }])), [
			{
				ruleId: "ENG-V05",
				code: "node_invalid",
				nodeId: "x",
				pointer: "/nodes/1",
			},
		]);
	});

	it.each([
		{ ...trigger, position: {} },
		{ ...trigger, type: 7 },
		{ ...trigger, config: [] },
	])(
		"ENG-V05 rejects position, non-string type, or non-object config (%j)",
		(node) => {
			expectErrors(validate(graph([node])), [
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "t",
					pointer: "/nodes/0",
				},
			]);
		},
	);

	it.each(["", "a/b", "a\n", "a".repeat(65), 7, null])(
		"ENG-V05 and V06 point only to indices when IDs are unusable (%j)",
		(id) => {
			expectErrors(
				validate(graph([{ ...trigger, id }], [{ ...edge1, id }])),
				[
					{
						ruleId: "ENG-V05",
						code: "node_invalid",
						pointer: "/nodes/0",
					},
					{
						ruleId: "ENG-V06",
						code: "edge_invalid",
						pointer: "/edges/0",
					},
				],
			);
		},
	);

	it("ENG-V06 rejects extra edge fields", () => {
		expectErrors(
			validate(graph([trigger, stepA], [{ ...edge1, label: "x" }])),
			[
				{
					ruleId: "ENG-V06",
					code: "edge_invalid",
					edgeId: "e1",
					pointer: "/edges/0",
				},
			],
		);
	});

	it.each([
		{ ...edge1, source: 3, target: "ghost" },
		{ ...edge1, source: "x/y" },
		{ ...edge1, sourceOutput: false },
	])(
		"ENG-V06 rejects bad endpoint or output types without V10 (%j)",
		(connection) => {
			expectErrors(validate(graph([trigger, stepA], [connection])), [
				{
					ruleId: "ENG-V06",
					code: "edge_invalid",
					edgeId: "e1",
					pointer: "/edges/0",
				},
			]);
		},
	);

	it("leaves string sourceOutput values for V17 and V18", () => {
		const connection = { ...edge1, sourceOutput: "future-check" };
		const result = validate(graph([trigger, stepA], [connection]));
		if (!result.ok) throw new Error("Expected a structurally valid graph");
		expect(result.graph.edges).toStrictEqual([connection]);
	});

	it("ENG-V07 reports each duplicate node after the first occurrence", () => {
		const repeated = transform("a", 2);
		expectErrors(validate(graph([trigger, stepA, repeated], [edge1])), [
			{
				ruleId: "ENG-V07",
				code: "duplicate_node_id",
				nodeId: "a",
				pointer: "/nodes/2",
			},
		]);
		expectErrors(
			validate(graph([trigger, stepA, repeated, repeated], [edge1])),
			[
				{
					ruleId: "ENG-V07",
					code: "duplicate_node_id",
					nodeId: "a",
					pointer: "/nodes/2",
				},
				{
					ruleId: "ENG-V07",
					code: "duplicate_node_id",
					nodeId: "a",
					pointer: "/nodes/3",
				},
			],
		);
	});

	it("ENG-V07 sees usable IDs from nodes that fail V05", () => {
		const broken = { id: "a", type: "transform" };
		expectErrors(
			validate(graph([trigger, broken, stepA, broken], [edge1])),
			[
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "a",
					pointer: "/nodes/1",
				},
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "a",
					pointer: "/nodes/3",
				},
				{
					ruleId: "ENG-V07",
					code: "duplicate_node_id",
					nodeId: "a",
					pointer: "/nodes/2",
				},
				{
					ruleId: "ENG-V07",
					code: "duplicate_node_id",
					nodeId: "a",
					pointer: "/nodes/3",
				},
			],
		);
	});

	it("ENG-V08 reports the repeated edge ID", () => {
		expectErrors(
			validate(
				graph([trigger, stepA, stepB], [edge1, { ...edge2, id: "e1" }]),
			),
			[
				{
					ruleId: "ENG-V08",
					code: "duplicate_edge_id",
					edgeId: "e1",
					pointer: "/edges/1",
				},
			],
		);
	});

	it("ENG-V08 includes IDs from edges that failed V06", () => {
		expectErrors(
			validate(
				graph([trigger, stepA], [{ id: "e1" }, edge1, { id: "e1" }]),
			),
			[
				{
					ruleId: "ENG-V06",
					code: "edge_invalid",
					edgeId: "e1",
					pointer: "/edges/0",
				},
				{
					ruleId: "ENG-V06",
					code: "edge_invalid",
					edgeId: "e1",
					pointer: "/edges/2",
				},
				{
					ruleId: "ENG-V08",
					code: "duplicate_edge_id",
					edgeId: "e1",
					pointer: "/edges/1",
				},
				{
					ruleId: "ENG-V08",
					code: "duplicate_edge_id",
					edgeId: "e1",
					pointer: "/edges/2",
				},
			],
		);
	});

	it("ENG-V10 reports only once per edge, including when both endpoints are missing", () => {
		expectErrors(validate(graph([trigger], [edge("e1", "t", "ghost")])), [
			{ ruleId: "ENG-V10", code: "edge_node_not_found", edgeId: "e1" },
		]);
		expectErrors(
			validate(graph([trigger], [edge("e1", "ghost1", "ghost2")])),
			[{ ruleId: "ENG-V10", code: "edge_node_not_found", edgeId: "e1" }],
		);
	});

	it("ENG-E02 keeps V09 and V10 independent", () => {
		const nodes = [trigger, { id: "x", type: "http", config: {} }];
		const unknown: ExpectedError = {
			ruleId: "ENG-V09",
			code: "unknown_node_type",
			nodeId: "x",
		};
		// A V25 do exemplo sem conexões entra na 2.1c.
		expectErrors(validate(graph(nodes)), [unknown]);
		expectErrors(validate(graph(nodes, [edge("e1", "t", "ghost")])), [
			unknown,
			{ ruleId: "ENG-V10", code: "edge_node_not_found", edgeId: "e1" },
		]);
		expectErrors(validate(graph(nodes, [edge("e1", "t", "x")])), [unknown]);
	});

	it("ENG-E02 orders errors by rule and by array indices rather than ID text", () => {
		expectErrors(
			validate(
				graph(
					[
						trigger,
						{ id: "z" },
						{ id: "a" },
						{ id: "z" },
						{ id: "a" },
					],
					[edge("z", "t", "ghost"), edge("a", "t", "ghost")],
				),
			),
			[
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "z",
					pointer: "/nodes/1",
				},
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "a",
					pointer: "/nodes/2",
				},
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "z",
					pointer: "/nodes/3",
				},
				{
					ruleId: "ENG-V05",
					code: "node_invalid",
					nodeId: "a",
					pointer: "/nodes/4",
				},
				{
					ruleId: "ENG-V07",
					code: "duplicate_node_id",
					nodeId: "z",
					pointer: "/nodes/3",
				},
				{
					ruleId: "ENG-V07",
					code: "duplicate_node_id",
					nodeId: "a",
					pointer: "/nodes/4",
				},
				{ ruleId: "ENG-V10", code: "edge_node_not_found", edgeId: "z" },
				{ ruleId: "ENG-V10", code: "edge_node_not_found", edgeId: "a" },
			],
		);
	});

	it("ENG-E01 keeps graph values out of details", () => {
		const marker = "DO_NOT_ECHO_GRAPH";
		const result = validate(
			graph(
				[{ id: marker, type: marker, config: { value: marker } }],
				[edge(marker, marker, marker + "_2")],
			),
		);
		if (result.ok)
			throw new Error("Expected a structural validation error");
		expect(result.errors).toHaveLength(2);
		for (const { detail } of result.errors)
			expect(detail).not.toContain(marker);
	});

	it("accepts prototype-like IDs and IDs of 64 ASCII characters", () => {
		const longId = "aB0_-".repeat(12) + "aB0_";
		expect(
			validate(
				graph(
					[{ ...trigger, id: "__proto__" }, transform(longId, 1)],
					[edge("constructor", "__proto__", longId)],
				),
			).ok,
		).toBe(true);
	});
});
