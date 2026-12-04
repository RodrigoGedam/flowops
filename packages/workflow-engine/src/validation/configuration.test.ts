import { expect, it } from "vitest";
import { readJson, type GraphStructureOptions } from "../index.js";
import { validateGraphStructure } from "./validate.js";

const trigger = { id: "t", type: "manual_trigger", config: {} };
const condition = (config: unknown, id = "c") => ({
	id,
	type: "condition",
	config,
});
const transform = (mapping: unknown) => ({
	id: "a",
	type: "transform",
	config: { mapping },
});
const fault = (config: unknown) => ({
	id: "f",
	type: "fault_injection",
	config,
});
const edge = (source: string, target: string, id = "e1") => ({
	id,
	source,
	target,
});
const clause = { path: "order.total_cents", operator: ">", value: 500 };

function readAndValidate(
	source: string,
	options?: Partial<GraphStructureOptions>,
) {
	const parsed = readJson(source, { mode: "document", maxDepth: 38 });
	if (!parsed.ok) throw new Error("Expected a graph accepted by the reader");
	return validateGraphStructure(parsed.node, {
		faultInjectionEnabled: true,
		...options,
	});
}

function graphText(nodes: unknown[], edges: unknown[] = []) {
	return JSON.stringify({ schemaVersion: 1, nodes, edges }, undefined, 2);
}

function errors(source: string, options?: Partial<GraphStructureOptions>) {
	const result = readAndValidate(source, options);
	if (result.ok) throw new Error("Expected a graph validation error");
	return result.errors.map(({ detail, ...error }) => {
		expect(detail).toEqual(expect.any(String));
		return error;
	});
}

const v11 = { ruleId: "ENG-V11", code: "trigger_config_invalid", nodeId: "t" };
const v12 = {
	ruleId: "ENG-V12",
	code: "condition_config_invalid",
	nodeId: "c",
};
const v13 = {
	ruleId: "ENG-V13",
	code: "transform_config_invalid",
	nodeId: "a",
};
const v14 = {
	ruleId: "ENG-V14",
	code: "fault_injection_config_invalid",
	nodeId: "f",
};
const v15 = {
	ruleId: "ENG-V15",
	code: "fault_injection_disabled",
	nodeId: "f",
};
const v16 = { ruleId: "ENG-V16", code: "node_config_too_large", nodeId: "a" };
const v17 = {
	ruleId: "ENG-V17",
	code: "condition_output_invalid",
	edgeId: "e2",
};
const v18 = {
	ruleId: "ENG-V18",
	code: "unexpected_source_output",
	edgeId: "e1",
};
const v27 = { ruleId: "ENG-V27", code: "literal_unicode_invalid", nodeId: "a" };
const v28 = { ruleId: "ENG-V28", code: "literal_integer_unsafe", nodeId: "c" };
const v29 = { ruleId: "ENG-V29", code: "node_config_too_deep", nodeId: "a" };

it.each([
	[graphText([{ ...trigger, config: { cron: "* * * * *" } }]), v11],
	[
		graphText(
			[trigger, condition({ ...clause, value: "500" })],
			[edge("t", "c")],
		),
		v12,
	],
	[
		graphText(
			[trigger, transform({ orderId: "order.id" })],
			[edge("t", "a")],
		),
		v13,
	],
	[
		graphText(
			[
				trigger,
				condition({ path: "a", operator: "exists", value: true }),
				transform({ k: { value: 1 } }),
			],
			[edge("t", "c"), { ...edge("c", "a", "e2"), sourceOutput: "yes" }],
		),
		v17,
	],
	[
		graphText(
			[trigger, transform({ k: { value: 1 } })],
			[{ ...edge("t", "a"), sourceOutput: "true" }],
		),
		v18,
	],
] as const)("matches specification example %#", (source, expected) => {
	expect(errors(source)).toStrictEqual([expected]);
});

it.each([
	"order..id",
	"order.items[0]",
	"$.order",
	"$steps",
	"$steps.a/b",
	"$steps." + "x".repeat(65),
])("rejects invalid condition and mapping path %s", (path) => {
	expect(errors(graphText([condition({ ...clause, path })]))).toStrictEqual([
		v12,
	]);
	expect(errors(graphText([transform({ k: { path } })]))).toStrictEqual([
		v13,
	]);
});

it.each([
	{ all: [{ any: [] }] },
	{ all: [clause], any: [clause] },
	{ all: [] },
	{ any: Array.from({ length: 21 }, () => clause) },
	{ ...clause, operator: "between" },
	{ path: "order", operator: "exists" },
	{ ...clause, operator: "exists" },
	{ ...clause, operator: "contains", value: {} },
])("rejects invalid condition form %j", (config) => {
	expect(errors(graphText([condition(config)]))).toStrictEqual([v12]);
});

it("accepts 20 clauses in either condition group and paths with optional steps segments", () => {
	const clauses = Array.from({ length: 20 }, () => ({
		...clause,
		path: "$steps.a_-0",
	}));
	for (const config of [{ all: clauses }, { any: clauses }])
		expect(readAndValidate(graphText([condition(config)])).ok).toBe(true);
	const source = graphText([
		transform({ k: { path: "$steps.a_-0.items.0.sku" } }),
	]);
	expect(readAndValidate(source).ok).toBe(true);
});

it.each(["==", "!=", "contains", ">", ">=", "<", "<=", "exists"])(
	"accepts the specified value type for condition operator %s",
	(operator) => {
		const value =
			operator === "exists"
				? true
				: ["==", "!=", "contains"].includes(operator)
					? null
					: 1;
		expect(
			readAndValidate(
				graphText([condition({ ...clause, operator, value })]),
			).ok,
		).toBe(true);
	},
);

it("accepts 50 mapping fields and rejects empty, excessive, reserved and malformed fields", () => {
	const mapping = Object.fromEntries(
		Array.from({ length: 50 }, (_, index) => [
			`f_${index}`,
			{ value: index },
		]),
	);
	expect(readAndValidate(graphText([transform(mapping)])).ok).toBe(true);
	for (const invalid of [
		{},
		{ ...mapping, f_50: { value: 0 } },
		{ ["__proto__"]: { value: 0 } },
		{ "a.b": { value: 0 } },
		{ k: { path: "order.id", value: 0 } },
		{ k: {} },
	])
		expect(errors(graphText([transform(invalid)]))).toStrictEqual([v13]);
});

function faultGraph(token: string): string {
	return graphText(
		[trigger, fault({ fail_first_n_attempts: "TOKEN" })],
		[edge("t", "f")],
	).replace('"TOKEN"', token);
}

it.each(["100.0000000000000001", "-1", "-0", "1.5", "2.0", "2e0", "101"])(
	"ENG-V14 rejects fault injection token %s",
	(token) => expect(errors(faultGraph(token))).toStrictEqual([v14]),
);

it.each(["0", "100"])("accepts fault injection token %s", (token) => {
	expect(readAndValidate(faultGraph(token)).ok).toBe(true);
});

it("ENG-V15 applies independently of the fault injection configuration shape", () => {
	const options = { faultInjectionEnabled: false };
	expect(errors(faultGraph("2"), options)).toStrictEqual([v15]);
	expect(errors(faultGraph("2e0"), options)).toStrictEqual([v14, v15]);
	expect(
		errors(graphText([fault({ fail_first_n_attempts: 1, extra: 0 })])),
	).toStrictEqual([v14]);
});

it("ENG-V16 measures the compact 41 bytes in the specification example", () => {
	const source = graphText(
		[trigger, transform({ priority: { value: "high" } })],
		[edge("t", "a")],
	);
	expect(errors(source, { maxNodeConfigBytes: 32 })).toStrictEqual([v16]);
	expect(readAndValidate(source, { maxNodeConfigBytes: 41 }).ok).toBe(true);
});

it("ENG-V16 accepts 8192 bytes and rejects 8193 by default", () => {
	const overhead = Buffer.byteLength(
		JSON.stringify(transform({ k: { value: "" } }).config),
	);
	expect(
		readAndValidate(
			graphText([
				transform({ k: { value: "a".repeat(8192 - overhead) } }),
			]),
		).ok,
	).toBe(true);
	expect(
		errors(
			graphText([
				transform({ k: { value: "a".repeat(8193 - overhead) } }),
			]),
		),
	).toStrictEqual([v16]);
});

it("ENG-V16 counts escapes, Unicode bytes, separators and the serialized number", () => {
	const config = transform({
		k: { value: { 'é"': ["😀", "\n", "\\", 12, -0, {}, [], true, null] } },
	});
	const size = Buffer.byteLength(JSON.stringify(config.config));
	const source = graphText([config]).replace("12,", "1.2000e1,");
	expect(readAndValidate(source, { maxNodeConfigBytes: size }).ok).toBe(true);
	expect(errors(source, { maxNodeConfigBytes: size - 1 })).toStrictEqual([
		v16,
	]);
});

it("ENG-V17 requires a branch from a condition, even if the target fails V09", () => {
	expect(
		errors(
			graphText(
				[condition(clause), { ...transform({}), type: "http" }],
				[edge("c", "a", "e2")],
			),
		),
	).toStrictEqual([
		{ ruleId: "ENG-V09", code: "unknown_node_type", nodeId: "a" },
		v17,
	]);
});

it("skips V17 and V18 for rejected source nodes and V06-rejected edges", () => {
	const nodes = [
		trigger,
		{ ...condition({}), extra: true },
		{ id: "u", type: "http", config: {} },
	];
	expect(
		errors(
			graphText(nodes, [
				edge("c", "t", "e2"),
				{ ...edge("u", "t", "e3"), sourceOutput: "true" },
				{ ...edge("t", "u", "e4"), sourceOutput: false },
			]),
		),
	).toStrictEqual([
		{
			ruleId: "ENG-V05",
			code: "node_invalid",
			nodeId: "c",
			pointer: "/nodes/1",
		},
		{
			ruleId: "ENG-V06",
			code: "edge_invalid",
			edgeId: "e4",
			pointer: "/edges/2",
		},
		{ ruleId: "ENG-V09", code: "unknown_node_type", nodeId: "u" },
	]);
});

function literalGraph(node: unknown, token: string, id: string): string {
	return graphText([trigger, node], [edge("t", id)]).replace(
		'"LITERAL"',
		token,
	);
}

const transformLiteral = (token: string) =>
	literalGraph(transform({ k: { value: "LITERAL" } }), token, "a");
const conditionLiteral = (token: string, group?: "any" | "all") => {
	const item = { ...clause, value: "LITERAL" };
	return literalGraph(
		condition(group === undefined ? item : { [group]: [item] }),
		token,
		"c",
	);
};
const nestedArrays = (depth: number, body = "") =>
	"[".repeat(depth) + body + "]".repeat(depth);

it.each([
	'"x\\u0000y"',
	'"\\ud800"',
	'{"nested":[{"bad\\u0000key":1}]}',
	'["\\u0000","\\udc00"]',
])("ENG-V27 rejects invalid literals once for %s", (token) =>
	expect(errors(transformLiteral(token))).toStrictEqual([v27]),
);

it.each(['"\\ud83d\\ude00"', '"\\\\u0000"'])(
	"accepts Unicode literal %s",
	(token) => {
		expect(readAndValidate(transformLiteral(token)).ok).toBe(true);
	},
);

it.each([
	"9007199254740991.1",
	"9.007199254740992e15",
	"-9007199254740992",
	"1e400",
])("ENG-V28 rejects the exact decimal %s", (token) =>
	expect(errors(conditionLiteral(token))).toStrictEqual([v28]),
);

it.each([
	"9007199254740991",
	"-9007199254740991",
	"9.007199254740991000e15",
	"50000.000000000000001",
])("accepts and converts the safe decimal %s", (token) => {
	const result = readAndValidate(conditionLiteral(token));
	if (!result.ok) throw new Error("Expected a valid graph");
	expect(result.graph.nodes[1]?.config).toStrictEqual({
		...clause,
		value: Number(token),
	});
});

// Numa config que mistura as formas, o que não é literal de cláusula fica só com a V12.
it.each([
	["unsafe integer at the root", "all", "9007199254740992"],
	["unsafe integer at the root", "any", "9007199254740992"],
	["U+0000 at the root", "all", '"\\u0000"'],
	["33 arrays at the root", "all", nestedArrays(33)],
])("reports only V12 for %s beside %s", (_name, group, token) => {
	const config = { [group]: [clause], value: "LITERAL" };
	const source = literalGraph(condition(config), token, "c");
	expect(errors(source)).toStrictEqual([v12]);
});

it("reports only V12 for clauses of a config with both all and any", () => {
	const unsafe = { path: "a", operator: "==", value: "LITERAL" };
	const source = literalGraph(
		condition({ all: [clause], any: [unsafe] }),
		"9007199254740992",
		"c",
	);
	expect(errors(source)).toStrictEqual([v12]);
});

it.each(["all", "any"] as const)(
	"still checks the literals of the clauses in %s",
	(group) => {
		expect(
			errors(conditionLiteral("9007199254740992", group)),
		).toStrictEqual([v28]);
	},
);

it("ENG-V29 rejects 32 nested arrays in a transform literal and accepts 31", () => {
	expect(errors(transformLiteral(nestedArrays(32)))).toStrictEqual([v29]);
	expect(readAndValidate(transformLiteral(nestedArrays(31))).ok).toBe(true);
});

it("ENG-V29 rejects 33 arrays in a single condition and leaves 32 to V12", () => {
	expect(errors(conditionLiteral(nestedArrays(33)))).toStrictEqual([
		{ ...v29, nodeId: "c" },
	]);
	expect(errors(conditionLiteral(nestedArrays(32)))).toStrictEqual([v12]);
});

it("ENG-V29 ignores the contents of nonliteral trigger and fault configuration members", () => {
	const token = nestedArrays(34);
	expect(
		errors(
			literalGraph(
				{ ...trigger, id: "extra", config: { x: "LITERAL" } },
				token,
				"extra",
			),
		),
	).toStrictEqual([{ ...v11, nodeId: "extra" }]);
	expect(
		errors(
			literalGraph(
				fault({ fail_first_n_attempts: "LITERAL" }),
				token,
				"f",
			),
			{ faultInjectionEnabled: false },
		),
	).toStrictEqual([v14, v15]);
});

it.each([
	transformLiteral(nestedArrays(33)),
	conditionLiteral(nestedArrays(33), "all"),
	conditionLiteral(nestedArrays(33), "any"),
	literalGraph(
		{ ...trigger, id: "extra", config: { x: "LITERAL" } },
		nestedArrays(35),
		"extra",
	),
])("the reader rejects an over-depth document before phase 3", (source) => {
	expect(readJson(source, { mode: "document", maxDepth: 38 })).toStrictEqual({
		ok: false,
		error: { kind: "too_deep", scope: { kind: "document" } },
	});
});

it("ENG-V29 precedes shape, size, Unicode and numeric literal checks for each node", () => {
	const deep = nestedArrays(32, '"x\\u0000", 1e400');
	const source = literalGraph(
		transform({ k: { path: "id", value: "LITERAL" } }),
		deep,
		"a",
	);
	expect(errors(source, { maxNodeConfigBytes: 2 })).toStrictEqual([v29]);
	expect(
		errors(conditionLiteral(nestedArrays(33, '"\\ud800",1e400')), {
			maxNodeConfigBytes: 2,
		}),
	).toStrictEqual([{ ...v29, nodeId: "c" }]);
});

it("sorts mixed configuration, edge and numeric errors by rule and primary index", () => {
	const nodes = [
		condition({ ...clause, path: "$.order", value: "LITERAL" }, "z"),
		condition({ ...clause, path: "a..b", value: "LITERAL" }, "a"),
		trigger,
	];
	const source = graphText(nodes, [
		edge("a", "t", "z-edge"),
		edge("z", "t", "a-edge"),
	]).replaceAll('"LITERAL"', "9007199254740991.1");
	expect(errors(source)).toStrictEqual([
		{ ...v12, nodeId: "z" },
		{ ...v12, nodeId: "a" },
		{ ...v17, edgeId: "z-edge" },
		{ ...v17, edgeId: "a-edge" },
		{ ...v28, nodeId: "z" },
		{ ...v28, nodeId: "a" },
	]);
});

it("constructs literal __proto__ as an own data property and preserves serialization", () => {
	const token = '{"__proto__":{"x":1}}';
	const result = readAndValidate(transformLiteral(token));
	if (!result.ok) throw new Error("Expected a valid graph");
	const node = result.graph.nodes[1];
	if (node?.type !== "transform")
		throw new Error("Expected a transform node");
	const field = node.config.mapping.k;
	if (!field || !("value" in field))
		throw new Error("Expected a mapping literal");
	const value = field.value;
	if (value === null || typeof value !== "object")
		throw new Error("Expected an object literal");
	expect(Object.hasOwn(value, "__proto__")).toBe(true);
	expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
	expect(JSON.stringify(value)).toBe(token);
});

it("keeps configuration and edge values out of error details", () => {
	const marker = "DO_NOT_ECHO_CONFIG";
	const text = graphText(
		[
			trigger,
			condition({ ...clause, path: marker, value: marker }),
			transform({ [marker]: { value: marker + "\0" } }),
		],
		[{ ...edge("c", "a", "e2"), sourceOutput: marker }],
	);
	const result = readAndValidate(text);
	if (result.ok) throw new Error("Expected graph validation errors");
	expect(result.errors).toHaveLength(3);
	for (const { detail } of result.errors)
		expect(detail).not.toContain(marker);
});
