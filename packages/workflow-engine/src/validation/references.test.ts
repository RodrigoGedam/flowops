import { describe, expect, it } from "vitest";
import * as api from "../index.js";
import { readJson, validateGraph } from "../index.js";
import { validateDocument } from "./document.js";
import { ValidationErrors } from "./errors.js";
import { validateReferences } from "./references.js";
import { validateStructure } from "./structure.js";

const trigger = { id: "t", type: "manual_trigger", config: {} };
const clause = (path: string) => ({ path, operator: "exists", value: true });
const condition = (id: string, config: unknown = clause("a")) => ({
	id,
	type: "condition",
	config,
});
const transform = (id: string, ...paths: string[]) => {
	const mapping: Record<string, object> = {
		literal: { value: "$steps.ghost" },
	};
	for (const [index, path] of paths.entries())
		mapping[`f${index}`] = { path };
	return { id, type: "transform", config: { mapping } };
};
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

// t → c; ramo "true": left → deep; ramo "false": right.
const edges = [
	edge("e1", "t", "c"),
	edge("e2", "c", "left", "true"),
	edge("e3", "c", "right", "false"),
	edge("e4", "left", "deep"),
];

interface Overrides {
	c?: unknown;
	left?: string[];
	right?: string[];
	deep?: string[];
}

function tree({ c, left = [], right = [], deep = [] }: Overrides) {
	return [
		trigger,
		condition("c", c),
		transform("left", ...left),
		transform("right", ...right),
		transform("deep", ...deep),
	];
}

function validate(nodes: unknown[], connections: unknown[] = edges) {
	const parsed = readJson(
		JSON.stringify({ schemaVersion: 1, nodes, edges: connections }),
		{ mode: "document", maxDepth: 38 },
	);
	if (!parsed.ok) throw new Error("Expected a graph accepted by the reader");
	return validateGraph(parsed.node, { faultInjectionEnabled: true });
}

function errors(nodes: unknown[], connections?: unknown[]) {
	const result = validate(nodes, connections);
	if (result.ok) throw new Error("Expected a graph validation error");
	return result.errors.map(({ detail, ...error }) => {
		expect(detail).toEqual(expect.any(String));
		return error;
	});
}

const v26 = (nodeId: string) => ({
	ruleId: "ENG-V26",
	code: "step_reference_invalid",
	nodeId,
});

describe("ENG-V26", () => {
	it("accepts every ancestor, with or without segments", () => {
		const nodes = tree({
			left: ["$steps.t", "$steps.c.result"],
			right: ["$steps.t.x", "$steps.c"],
			deep: ["$steps.t", "$steps.c.result", "$steps.left.literal"],
		});
		expect(validate(nodes).ok).toBe(true);
	});

	it("ignores $steps in literals and a path without the prefix", () => {
		expect(validate(tree({ left: ["steps.ghost"] })).ok).toBe(true);
	});

	it.each<[string, Overrides, string]>([
		["itself", { left: ["$steps.left"] }, "left"],
		["its child", { left: ["$steps.deep"] }, "left"],
		["another branch", { left: ["$steps.right"] }, "left"],
		["the other branch", { right: ["$steps.left"] }, "right"],
		["a cousin below another branch", { right: ["$steps.deep"] }, "right"],
		["an unrelated deeper node", { deep: ["$steps.right"] }, "deep"],
		["a missing ID", { deep: ["$steps.ghost.k"] }, "deep"],
	])("rejects a reference to %s", (_name, paths, nodeId) => {
		expect(errors(tree(paths))).toStrictEqual([v26(nodeId)]);
	});

	it.each([
		["a single clause", clause("$steps.left")],
		["all", { all: [clause("$steps.t"), clause("$steps.left")] }],
		["any", { any: [clause("$steps.t"), clause("$steps.ghost")] }],
	])("checks condition paths in %s", (_name, config) => {
		expect(errors(tree({ c: config }))).toStrictEqual([v26("c")]);
	});

	it("accepts ancestors inside all and any", () => {
		for (const group of ["all", "any"]) {
			const config = { [group]: [clause("$steps.t"), clause("a.b")] };
			expect(validate(tree({ c: config })).ok).toBe(true);
		}
	});

	it("reports one error per node, in node order", () => {
		const nodes = tree({
			c: { all: [clause("$steps.c"), clause("$steps.ghost")] },
			left: ["$steps.right", "$steps.ghost"],
			deep: ["$steps.t", "$steps.deep"],
		});
		expect(errors(nodes)).toStrictEqual([
			v26("c"),
			v26("left"),
			v26("deep"),
		]);
		expect(errors(nodes.toReversed())).toStrictEqual([
			v26("deep"),
			v26("left"),
			v26("c"),
		]);
	});
});

describe("ENG-E02 phase 5", () => {
	it("does not run with a topology error", () => {
		expect(
			errors([trigger, transform("a", "$steps.ghost")], []),
		).toStrictEqual([
			{ ruleId: "ENG-V25", code: "unreachable_node", nodeId: "a" },
		]);
	});

	it("does not run with a configuration error", () => {
		const invalid = { ...condition("c"), config: {} };
		expect(
			errors(
				[trigger, invalid, transform("a", "$steps.ghost")],
				[edge("e1", "t", "c"), edge("e2", "c", "a", "true")],
			),
		).toStrictEqual([
			{
				ruleId: "ENG-V12",
				code: "condition_config_invalid",
				nodeId: "c",
			},
		]);
	});
});

// Sem a proteção contra revisita, este teste não termina e o processo cai por memória.
it("finishes on the ENG-X05 cycle when called without the phase gate", () => {
	const parsed = readJson(
		JSON.stringify({
			schemaVersion: 1,
			nodes: [trigger, transform("a"), transform("b")],
			edges: [
				edge("e1", "t", "a"),
				edge("e2", "a", "b"),
				edge("e3", "b", "a"),
			],
		}),
		{ mode: "document", maxDepth: 38 },
	);
	if (!parsed.ok) throw new Error("Expected a graph accepted by the reader");
	const errors = new ValidationErrors();
	const document = validateDocument(parsed.node, errors);
	if (!document) throw new Error("Expected a graph document");
	const structure = validateStructure(document, errors);
	validateReferences(structure, errors);
	expect(errors.ordered()).toStrictEqual([]);
});

it("does not echo graph values in topology and reference details", () => {
	const marker = "DO_NOT_ECHO";
	const results = [
		validate(tree({ left: [`$steps.${marker}`] })),
		validate(
			[trigger, transform(marker)],
			[edge(marker, marker, marker), edge("e2", marker, marker)],
		),
		validate([transform(marker)], []),
	];
	for (const result of results) {
		if (result.ok) throw new Error("Expected graph validation errors");
		expect(result.errors.length).toBeGreaterThan(0);
		for (const { detail } of result.errors)
			expect(detail).not.toContain(marker);
	}
});

it("exposes only the complete graph validation", () => {
	expect(api.validateGraph).toBeTypeOf("function");
	expect(Object.keys(api)).not.toContain("validateGraphStructure");
});
