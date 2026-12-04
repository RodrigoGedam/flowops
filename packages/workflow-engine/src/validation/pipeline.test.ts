import { describe, expect, it, vi } from "vitest";
import { resolveGraphLimits } from "../graph/limits.js";
import { ValidationErrors } from "./errors.js";
import { runGraphPhases } from "./pipeline.js";

it("uses the defaults independently and accepts positive safe overrides", () => {
	const options = { faultInjectionEnabled: true };
	expect(resolveGraphLimits(options)).toEqual({
		...options,
		maxNodes: 50,
		maxEdges: 100,
		maxNodeConfigBytes: 8192,
	});
	expect(resolveGraphLimits({ ...options, maxNodes: 1 })).toEqual({
		...options,
		maxNodes: 1,
		maxEdges: 100,
		maxNodeConfigBytes: 8192,
	});
	expect(
		resolveGraphLimits({ ...options, maxEdges: Number.MAX_SAFE_INTEGER }),
	).toEqual({
		...options,
		maxNodes: 50,
		maxEdges: Number.MAX_SAFE_INTEGER,
		maxNodeConfigBytes: 8192,
	});
});

describe("ENG-E02", () => {
	it("orders by rule and primary index, preserving ties", () => {
		const errors = new ValidationErrors();
		errors.add("ENG-V08", { edgeId: "earlier-rule-last" }, 0);
		errors.add("ENG-V07", { nodeId: "second" }, 12);
		errors.add("ENG-V07", { nodeId: "first" }, 2);
		errors.add("ENG-V07", { nodeId: "first-tie" }, 2);
		const items = errors.ordered().map(({ detail, ...error }) => {
			expect(detail).toEqual(expect.any(String));
			return error;
		});
		expect(items).toStrictEqual([
			{ ruleId: "ENG-V07", code: "duplicate_node_id", nodeId: "first" },
			{
				ruleId: "ENG-V07",
				code: "duplicate_node_id",
				nodeId: "first-tie",
			},
			{ ruleId: "ENG-V07", code: "duplicate_node_id", nodeId: "second" },
			{
				ruleId: "ENG-V08",
				code: "duplicate_edge_id",
				edgeId: "earlier-rule-last",
			},
		]);
	});

	it.each([1, 2, 3, undefined])(
		"gates later work when phase %s fails",
		(failed) => {
			const view = { schemaVersion: 1 as const, nodes: [], edges: [] };
			const build = vi.fn(() => view);
			const document = vi.fn((errors: ValidationErrors) => {
				if (failed === 1) {
					errors.add("ENG-V01", { pointer: "" });
					return undefined;
				}
				return view;
			});
			const limits = vi.fn(
				(_view: typeof view, errors: ValidationErrors) => {
					if (failed === 2) errors.add("ENG-V03", { nodeId: "n" }, 1);
				},
			);
			const structure = vi.fn(
				(_view: typeof view, errors: ValidationErrors) => {
					if (failed === 3) errors.add("ENG-V09", { nodeId: "n" }, 0);
					return view;
				},
			);

			const result = runGraphPhases({
				document,
				limits,
				structure,
				buildGraph: build,
			});
			expect(document).toHaveBeenCalledOnce();
			expect(limits).toHaveBeenCalledTimes(failed === 1 ? 0 : 1);
			expect(structure).toHaveBeenCalledTimes(
				failed === 1 || failed === 2 ? 0 : 1,
			);
			expect(build).toHaveBeenCalledTimes(failed === undefined ? 1 : 0);
			if (failed === undefined)
				expect(result).toStrictEqual({ ok: true, graph: view });
			else
				expect(result).toMatchObject({
					ok: false,
					errors: [expect.any(Object)],
				});
		},
	);

	it.each([
		["ENG-V12", true, false],
		["ENG-V05", false, false],
		["ENG-V06", false, false],
		["ENG-V07", false, false],
		["ENG-V08", false, false],
		["ENG-V10", false, false],
		["ENG-V09", true, false],
		[undefined, true, true],
	] as const)(
		"gates topology and references after %s",
		(ruleId, checkTopology, checkReferences) => {
			const graph = { schemaVersion: 1 as const, nodes: [], edges: [] };
			const structure = { nodes: [], edges: [] };
			const topology = vi.fn();
			const references = vi.fn();
			const result = runGraphPhases({
				document: () => graph,
				limits: () => undefined,
				structure: (_, errors) => {
					if (ruleId) errors.add(ruleId, { nodeId: "x" });
					return structure;
				},
				topology,
				references,
				buildGraph: () => graph,
			});
			expect(topology).toHaveBeenCalledTimes(Number(checkTopology));
			if (checkTopology)
				expect(topology).toHaveBeenCalledWith(
					structure,
					expect.any(ValidationErrors),
				);
			expect(references).toHaveBeenCalledTimes(Number(checkReferences));
			expect(result.ok).toBe(ruleId === undefined);
		},
	);

	it("blocks references and success when topology reports an error", () => {
		const graph = { schemaVersion: 1 as const, nodes: [], edges: [] };
		const references = vi.fn();
		const buildGraph = vi.fn(() => graph);
		const result = runGraphPhases({
			document: () => graph,
			limits: () => undefined,
			structure: () => graph,
			topology: (_, errors) => errors.add("ENG-V09", { nodeId: "x" }),
			references,
			buildGraph,
		});
		expect(result.ok).toBe(false);
		expect(references).not.toHaveBeenCalled();
		expect(buildGraph).not.toHaveBeenCalled();
	});
});
