import { describe, expect, it } from "vitest";
import type { GraphStructureOptions } from "../graph/limits.js";
import { readJson, validateGraph, type StructuralGraph } from "../index.js";

// Corpus da especificação do motor (ENG): os grafos JSON completos das seções 1 e 2 e do
// ENG-X05 estão copiados como texto, para o leitor ver os mesmos tokens do documento.
const spec = {
	g1: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "is_priority", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": 50000 } },
		{ "id": "set_priority", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" }, "priority": { "value": "high" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "is_priority" },
		{ "id": "e2", "source": "is_priority", "target": "set_priority", "sourceOutput": "true" }
	]
}`,
	g2: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "flaky", "type": "fault_injection", "config": { "fail_first_n_attempts": 2 } },
		{ "id": "after", "type": "transform", "config": { "mapping": { "status": { "value": "ok" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "flaky" },
		{ "id": "e2", "source": "flaky", "target": "after" }
	]
}`,
	g3: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "any": [
			{ "path": "order.total_cents", "operator": ">", "value": 50000 },
			{ "path": "customer.tags", "operator": "contains", "value": "vip" }
		] } },
		{ "id": "high", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" } } } },
		{ "id": "normal", "type": "transform", "config": { "mapping": { "priority": { "value": "normal" } } } },
		{ "id": "summary", "type": "transform", "config": { "mapping": { "ref": { "path": "$steps.high.orderId" }, "matched": { "path": "$steps.c.result" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "high", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "normal", "sourceOutput": "false" },
		{ "id": "e4", "source": "high", "target": "summary" }
	]
}`,
	repeated: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1, "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	ordering: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "a", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "b", "sourceOutput": "false" },
		{ "id": "e4", "source": "a", "target": "b" },
		{ "id": "e5", "source": "b", "target": "a" }
	]
}`,
	v01: String.raw`{ "schemaVersion": 1, "nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }] }`,
	v02: String.raw`{ "schemaVersion": 1.0000000000000001, "nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }], "edges": [] }`,
	v03: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "a", "target": "b" }]
}`,
	v04: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "a", "target": "b" }]
}`,
	v05: String.raw`{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }, { "id": "a", "type": "transform" }],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	v06: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a", "label": "x" }]
}`,
	v07: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	v08: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e1", "source": "a", "target": "b" }]
}`,
	v09: String.raw`{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }, { "id": "x", "type": "http", "config": {} }],
	"edges": [{ "id": "e1", "source": "t", "target": "x" }]
}`,
	v10: String.raw`{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }],
	"edges": [{ "id": "e1", "source": "t", "target": "ghost" }]
}`,
	v11: String.raw`{ "schemaVersion": 1, "nodes": [{ "id": "t", "type": "manual_trigger", "config": { "cron": "* * * * *" } }], "edges": [] }`,
	v12: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": "500" } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "c" }]
}`,
	v13: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "orderId": "order.id" } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	v14: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "f", "type": "fault_injection", "config": { "fail_first_n_attempts": 100.0000000000000001 } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "f" }]
}`,
	v15: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "f", "type": "fault_injection", "config": { "fail_first_n_attempts": 2 } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "f" }]
}`,
	v16: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "priority": { "value": "high" } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	v17: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "x", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "c" }, { "id": "e2", "source": "c", "target": "x", "sourceOutput": "yes" }]
}`,
	v18: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a", "sourceOutput": "true" }]
}`,
	v19: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "t", "target": "b" }]
}`,
	v20: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "a", "target": "t" }]
}`,
	v21: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "c", "target": "a", "sourceOutput": "true" }]
}`,
	v22: String.raw`{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }, { "id": "t2", "type": "manual_trigger", "config": {} }],
	"edges": []
}`,
	v23: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "x", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "x", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "x", "sourceOutput": "false" }
	]
}`,
	v24: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "a", "target": "b" }, { "id": "e2", "source": "b", "target": "a" }]
}`,
	v25: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": []
}`,
	v26: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "x", "type": "transform", "config": { "mapping": { "k": { "path": "$steps.y.k" } } } },
		{ "id": "y", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "x", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "y", "sourceOutput": "false" }
	]
}`,
	v27: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": "x\u0000y" } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	v28: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": 9007199254740991.1 } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "c" }]
}`,
	v29: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": [[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]] } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}`,
	x05: String.raw`{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "a" },
		{ "id": "e2", "source": "a", "target": "b" },
		{ "id": "e3", "source": "b", "target": "a" }
	]
}`,
};

function read(source: string) {
	return readJson(source, { mode: "document", maxDepth: 38 });
}

function validate(source: string, options?: Partial<GraphStructureOptions>) {
	const parsed = read(source);
	if (!parsed.ok) throw new Error("Expected a graph accepted by the reader");
	return validateGraph(parsed.node, {
		faultInjectionEnabled: true,
		...options,
	});
}

// Uma lista vazia significa grafo aceito.
function check(
	source: string,
	expected: object[],
	options?: Partial<GraphStructureOptions>,
) {
	const result = validate(source, options);
	const found = result.ok
		? []
		: result.errors.map(({ detail, ...error }) => {
				expect(detail).toEqual(expect.any(String));
				return error;
			});
	expect(found).toStrictEqual(expected);
	expect(result.ok).toBe(expected.length === 0);
}

const item = (rule: number, code: string, location: object) => ({
	ruleId: `ENG-V${String(rule).padStart(2, "0")}`,
	code,
	...location,
});
const node = (rule: number, code: string, nodeId: string) =>
	item(rule, code, { nodeId });
const connection = (rule: number, code: string, edgeId: string) =>
	item(rule, code, { edgeId });
const both = (rule: number, code: string, nodeId: string, edgeId: string) =>
	item(rule, code, { nodeId, edgeId });
const at = (rule: number, code: string, pointer: string) =>
	item(rule, code, { pointer });

const v01 = (pointer: string) => at(1, "graph_schema_invalid", pointer);
const v02 = at(2, "schema_version_unsupported", "/schemaVersion");
const v09 = node(9, "unknown_node_type", "x");
const v11 = node(11, "trigger_config_invalid", "t");
const v12 = (id: string) => node(12, "condition_config_invalid", id);
const v13 = (id: string) => node(13, "transform_config_invalid", id);
const v14 = (id: string) => node(14, "fault_injection_config_invalid", id);
const v16 = node(16, "node_config_too_large", "a");
const v19 = (nodeId: string, edgeId: string) =>
	both(19, "output_already_connected", nodeId, edgeId);
const v23 = (nodeId: string, edgeId: string) =>
	both(23, "join_not_allowed", nodeId, edgeId);
const v24 = (nodeId: string, edgeId: string) =>
	both(24, "graph_cycle", nodeId, edgeId);
const v25 = (id: string) => node(25, "unreachable_node", id);
const v27 = node(27, "literal_unicode_invalid", "a");
const v28 = node(28, "literal_integer_unsafe", "c");
const v29 = (id: string) => node(29, "node_config_too_deep", id);

describe("specification graphs", () => {
	it.each<[string, string, object[], Partial<GraphStructureOptions>?]>([
		["G1", spec.g1, []],
		["G2", spec.g2, []],
		["G3", spec.g3, []],
		[
			"E02 ordering",
			spec.ordering,
			[v23("a", "e5"), v23("b", "e4"), v24("a", "e5")],
		],
		["V01", spec.v01, [v01("/edges")]],
		["V02", spec.v02, [v02]],
		["V03", spec.v03, [node(3, "too_many_nodes", "b")], { maxNodes: 2 }],
		[
			"V04",
			spec.v04,
			[connection(4, "too_many_edges", "e2")],
			{ maxEdges: 1 },
		],
		[
			"V05",
			spec.v05,
			[item(5, "node_invalid", { nodeId: "a", pointer: "/nodes/1" })],
		],
		[
			"V06",
			spec.v06,
			[item(6, "edge_invalid", { edgeId: "e1", pointer: "/edges/0" })],
		],
		[
			"V07",
			spec.v07,
			[
				item(7, "duplicate_node_id", {
					nodeId: "a",
					pointer: "/nodes/2",
				}),
			],
		],
		[
			"V08",
			spec.v08,
			[
				item(8, "duplicate_edge_id", {
					edgeId: "e1",
					pointer: "/edges/1",
				}),
			],
		],
		["V09", spec.v09, [v09]],
		["V10", spec.v10, [connection(10, "edge_node_not_found", "e1")]],
		["V11", spec.v11, [v11]],
		["V12", spec.v12, [v12("c")]],
		["V13", spec.v13, [v13("a")]],
		["V14", spec.v14, [v14("f")]],
		[
			"V15",
			spec.v15,
			[node(15, "fault_injection_disabled", "f")],
			{ faultInjectionEnabled: false },
		],
		[
			"G2 with fault injection disabled",
			spec.g2,
			[node(15, "fault_injection_disabled", "flaky")],
			{ faultInjectionEnabled: false },
		],
		["V16", spec.v16, [v16], { maxNodeConfigBytes: 32 }],
		["V17", spec.v17, [connection(17, "condition_output_invalid", "e2")]],
		["V18", spec.v18, [connection(18, "unexpected_source_output", "e1")]],
		["V19", spec.v19, [v19("t", "e2")]],
		[
			"V20",
			spec.v20,
			[both(20, "root_missing", "t", "e2"), v24("t", "e2")],
		],
		["V21", spec.v21, [node(21, "root_not_manual_trigger", "c")]],
		["V22", spec.v22, [node(22, "multiple_roots", "t2")]],
		["V23", spec.v23, [v23("x", "e3")]],
		["V24", spec.v24, [v24("a", "e2")]],
		["V25", spec.v25, [v25("a")]],
		["V26", spec.v26, [node(26, "step_reference_invalid", "x")]],
		["V27", spec.v27, [v27]],
		["V28", spec.v28, [v28]],
		["V29", spec.v29, [v29("a")]],
		["X05", spec.x05, [v23("a", "e3"), v24("a", "e3")]],
	])("%s returns the exact result", (_name, source, expected, options) => {
		check(source, expected, options);
	});

	it("refuses the repeated value in the reader (ENG-L03)", () => {
		expect(read(spec.repeated)).toStrictEqual({
			ok: false,
			error: {
				kind: "duplicate_member",
				scope: { kind: "document" },
				pointer: "/nodes/1/config/mapping/k/value",
			},
		});
	});
});

const tooDeep = {
	ok: false,
	error: { kind: "too_deep", scope: { kind: "document" } },
};
const arrays = (depth: number) => "[".repeat(depth) + "]".repeat(depth);

// Troca um trecho que precisa existir; sem isso, uma variante poderia testar o original.
function swap(source: string, from: string, to: string): string {
	if (!source.includes(from))
		throw new Error(`Missing fixture text: ${from}`);
	return source.replace(from, to);
}

describe("specification variants of phases 1 to 3", () => {
	it("refuses 200000 nested arrays in the reader (ENG-L02, ENG-P20)", () => {
		const source = swap(
			spec.v18,
			'"sourceOutput": "true"',
			`"sourceOutput": ${arrays(200_000)}`,
		);
		expect(read(source)).toStrictEqual(tooDeep);
	});

	it("accepts a decimal equality that rounds to 50000 (ENG-L04)", () => {
		const source = swap(
			spec.g1,
			'"operator": ">", "value": 50000',
			'"operator": "==", "value": 50000.000000000000001',
		);
		check(source, []);
	});

	it.each([
		["2", [v02]],
		["1.0", [v02]],
		["1e0", [v02]],
		["1", []],
		['"1"', [v01("/schemaVersion")]],
	] as const)("ENG-V02 variant %s", (token, expected) => {
		check(swap(spec.v02, "1.0000000000000001", token), [...expected]);
	});

	it("ENG-V03 accepts 50 nodes and refuses 51 by default", () => {
		const chain = (size: number) => {
			const ids = Array.from({ length: size - 1 }, (_, i) => `n${i + 1}`);
			return JSON.stringify({
				schemaVersion: 1,
				nodes: [
					{ id: "n0", type: "manual_trigger", config: {} },
					...ids.map((id) => ({
						id,
						type: "transform",
						config: { mapping: { k: { value: 1 } } },
					})),
				],
				edges: ids.map((id, i) => ({
					id: `e${i}`,
					source: `n${i}`,
					target: id,
				})),
			});
		};
		check(chain(50), []);
		check(chain(51), [node(3, "too_many_nodes", "n50")]);
	});

	it.each(["-1", "-0", "1.5", "2.0", "2e0", "101"])(
		"ENG-V14 variant %s",
		(token) => {
			check(swap(spec.v14, "100.0000000000000001", token), [v14("f")]);
		},
	);

	it.each(["0", "100"])("ENG-V14 accepts %s", (token) => {
		check(swap(spec.v14, "100.0000000000000001", token), []);
	});

	it("ENG-V16 accepts 8192 bytes and refuses 8193 by default", () => {
		const overhead = JSON.stringify({
			mapping: { priority: { value: "" } },
		}).length;
		const sized = (bytes: number) =>
			swap(spec.v16, '"high"', `"${"a".repeat(bytes - overhead)}"`);
		check(sized(8192), []);
		check(sized(8193), [v16]);
	});

	it("ENG-V27 refuses an isolated surrogate", () => {
		check(swap(spec.v27, String.raw`x\u0000y`, String.raw`\ud800`), [v27]);
	});

	// O par de substitutos válido e o texto de seis caracteres, com a barra escapada no JSON.
	it.each([String.raw`"\ud83d\ude00"`, String.raw`"\\u0000"`])(
		"ENG-V27 accepts %s",
		(token) => {
			check(swap(spec.v27, String.raw`"x\u0000y"`, token), []);
		},
	);

	it.each(["9007199254740991", "-9007199254740991"])(
		"ENG-V28 accepts %s",
		(token) => {
			check(swap(spec.v28, "9007199254740991.1", token), []);
		},
	);

	it.each(["9.007199254740992e15", "-9007199254740992", "1e400"])(
		"ENG-V28 refuses %s",
		(token) => {
			check(swap(spec.v28, "9007199254740991.1", token), [v28]);
		},
	);

	it("ENG-V29 variants of the transform literal", () => {
		const literal = (depth: number) =>
			swap(spec.v29, arrays(32), arrays(depth));
		check(literal(31), []);
		expect(read(literal(33))).toStrictEqual(tooDeep);
	});

	it("ENG-V29 variants of a condition value", () => {
		const single = (depth: number) =>
			swap(spec.v12, '"500"', arrays(depth));
		check(single(33), [v29("c")]);
		check(single(32), [v12("c")]);
		for (const group of ["all", "any"]) {
			const grouped = swap(
				swap(single(33), '"config": { ', `"config": { "${group}": [{ `),
				`${arrays(33)} }`,
				`${arrays(33)} }] }`,
			);
			expect(read(grouped)).toStrictEqual(tooDeep);
		}
	});

	it("ENG-V29 variants of a trigger config", () => {
		const extra = (depth: number) =>
			swap(spec.v11, '"* * * * *"', arrays(depth));
		check(extra(34), [v11]);
		expect(read(extra(35))).toStrictEqual(tooDeep);
	});
});

describe("specification variants of phases 4 and 5", () => {
	const trigger = { id: "t", type: "manual_trigger", config: {} };
	const unknown = { id: "x", type: "http", config: {} };
	const graph = (nodes: unknown[], edges: unknown[] = []) =>
		JSON.stringify({ schemaVersion: 1, nodes, edges });

	it("ENG-E02 examples with an unknown node type", () => {
		check(graph([trigger, unknown]), [v09, v25("x")]);
		check(
			graph(
				[trigger, unknown],
				[{ id: "e1", source: "t", target: "ghost" }],
			),
			[v09, connection(10, "edge_node_not_found", "e1")],
		);
	});

	it("ENG-V20 refuses an empty graph", () => {
		check(graph([]), [at(20, "root_missing", "/nodes")]);
	});

	it("ENG-C04 accepts $steps.t and other ancestors", () => {
		const source = swap(
			spec.g3,
			'"ref": { "path": "$steps.high.orderId" }',
			'"ref": { "path": "$steps.t" }, "input": { "path": "steps.c.result" }',
		);
		check(source, []);
	});
});

const g1 = () => JSON.parse(spec.g1) as StructuralGraph;
const text = (graph: unknown) => JSON.stringify(graph);

describe("ENG-G01 to ENG-G09", () => {
	// G01, G03 e a base de G05 são G1 e G3, já aceitos na tabela acima.
	it.each([
		["G1", spec.g1],
		["G2", spec.g2],
		["G3", spec.g3],
		["G1 with a shared node and edge ID", swap(spec.g1, '"e1"', '"t"')],
	])("returns the typed graph of %s", (_name, source) => {
		const result = validate(source);
		if (!result.ok) throw new Error("Expected a valid graph");
		expect(result.graph).toStrictEqual(JSON.parse(source));
	});

	const withConfig = (id: string, config: unknown) => {
		const graph = g1();
		return text({
			...graph,
			nodes: graph.nodes.map((entry) =>
				entry.id === id ? { ...entry, config } : entry,
			),
		});
	};

	it.each(["all", "any"])("G05 limits %s to 1 to 20 clauses", (group) => {
		const clauses = (length: number) =>
			withConfig("is_priority", {
				[group]: Array.from({ length }, () => ({
					path: "order.total_cents",
					operator: ">",
					value: 50000,
				})),
			});
		check(clauses(20), []);
		check(clauses(0), [v12("is_priority")]);
		check(clauses(21), [v12("is_priority")]);
	});

	it("G06 limits a mapping to 1 to 50 fields, none named __proto__", () => {
		const fields = (length: number) =>
			Object.fromEntries(
				Array.from({ length }, (_, i) => [`f${i}`, { value: i }]),
			);
		const mapping = (value: object) =>
			withConfig("set_priority", { mapping: value });
		check(mapping(fields(50)), []);
		for (const invalid of [
			fields(0),
			fields(51),
			{ ["__proto__"]: { value: 1 } },
		])
			check(mapping(invalid), [v13("set_priority")]);
	});

	const attempts = (token: string) =>
		swap(
			spec.g2,
			'"fail_first_n_attempts": 2',
			`"fail_first_n_attempts": ${token}`,
		);

	it.each(["0", "100"])("G07 accepts %s attempts", (token) => {
		check(attempts(token), []);
	});

	it.each(["-1", "1.5", "2.0", "101"])("G07 refuses %s attempts", (token) => {
		check(attempts(token), [v14("flaky")]);
	});

	it("G08 refuses a second connection from the trigger", () => {
		const graph = JSON.parse(spec.g3) as StructuralGraph;
		graph.nodes.push({
			id: "extra",
			type: "transform",
			config: { mapping: { k: { value: 1 } } },
		});
		graph.edges.push({ id: "e5", source: "t", target: "extra" });
		check(text(graph), [v19("t", "e5")]);
	});

	it("G09 does not depend on the order of the lists", () => {
		const graph = g1();
		const straight = validate(spec.g1);
		const inverted = validate(
			text({
				...graph,
				nodes: graph.nodes.toReversed(),
				edges: graph.edges.toReversed(),
			}),
		);
		if (!straight.ok || !inverted.ok) throw new Error("Expected G1 valid");
		const byId = <Item extends { id: string }>(items: Item[]) =>
			new Map(items.map((entry) => [entry.id, entry]));
		expect(byId(inverted.graph.nodes)).toEqual(byId(straight.graph.nodes));
		expect(byId(inverted.graph.edges)).toEqual(byId(straight.graph.edges));
		// Os arrays mantêm a ordem recebida.
		expect(inverted.graph.nodes).toStrictEqual(graph.nodes.toReversed());
		expect(inverted.graph.edges).toStrictEqual(graph.edges.toReversed());
		check(
			text({ ...graph, nodes: graph.nodes.slice(0, 1), edges: [] }),
			[],
		);
	});
});
