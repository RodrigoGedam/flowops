import type { GraphNodeType } from "../graph/types.js";
import type { ValidationErrors } from "./errors.js";
import type { Structure } from "./structure.js";

export function validateSourceOutputs(
	{ nodes, edges }: Structure,
	errors: ValidationErrors,
): void {
	const sourceTypes = new Map<string, GraphNodeType>();
	for (const node of nodes) {
		if (node.failedRule === undefined && !sourceTypes.has(node.id))
			sourceTypes.set(node.id, node.type);
	}

	// O índice da conexão vem da lista original, inclusive quando V06 descartou itens.
	for (const { id: edgeId, source, sourceOutput, index } of edges) {
		const sourceType = sourceTypes.get(source);
		if (sourceType === undefined) continue;
		if (sourceType === "condition") {
			if (sourceOutput !== "true" && sourceOutput !== "false")
				errors.add("ENG-V17", { edgeId }, index);
		} else if (sourceOutput !== undefined) {
			errors.add("ENG-V18", { edgeId }, index);
		}
	}
}
