import { describe, expect, it, vi } from "vitest";
import { resolveGraphLimits } from "../graph/limits.js";
import { ValidationErrors } from "./errors.js";
import { runGraphPhases } from "./pipeline.js";

it("uses the defaults independently and accepts positive safe overrides", () => {
	expect(resolveGraphLimits({})).toEqual({ maxNodes: 50, maxEdges: 100 });
	expect(resolveGraphLimits({ maxNodes: 1 })).toEqual({
		maxNodes: 1,
		maxEdges: 100,
	});
	expect(resolveGraphLimits({ maxEdges: Number.MAX_SAFE_INTEGER })).toEqual({
		maxNodes: 50,
		maxEdges: Number.MAX_SAFE_INTEGER,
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
					return build;
				},
			);

			const result = runGraphPhases({ document, limits, structure });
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
});
