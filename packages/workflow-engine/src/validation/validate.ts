import {
	resolveGraphLimits,
	type GraphStructureOptions,
} from "../graph/limits.js";
import type { JsonNode } from "../reader/nodes.js";
import { validateConfigurations } from "./configuration.js";
import {
	validateDocument,
	validateLimits,
	type GraphDocument,
} from "./document.js";
import {
	runGraphPhases,
	type GraphPhases,
	type GraphStructureResult,
} from "./pipeline.js";
import { validateSourceOutputs } from "./source-output.js";
import {
	buildStructuralGraph,
	validateStructure,
	type Structure,
} from "./structure.js";
import { validateTopology } from "./topology.js";

function structuralPhases(
	root: JsonNode,
	options: GraphStructureOptions,
): GraphPhases<GraphDocument, Structure> {
	const limits = resolveGraphLimits(options);
	// A árvore preserva a grafia do número, necessária para distinguir o token 1 de 1.0.
	return {
		document: (errors) => validateDocument(root, errors),
		limits: (document, errors) => validateLimits(document, limits, errors),
		structure: (document, errors) => {
			const structure = validateStructure(document, errors);
			validateConfigurations(structure, limits, errors);
			validateSourceOutputs(structure, errors);
			return structure;
		},
		buildGraph: buildStructuralGraph,
	};
}

export function validateGraphStructure(
	root: JsonNode,
	options: GraphStructureOptions,
): GraphStructureResult {
	return runGraphPhases(structuralPhases(root, options));
}

export function validateGraph(
	root: JsonNode,
	options: GraphStructureOptions,
): GraphStructureResult {
	return runGraphPhases({
		...structuralPhases(root, options),
		topology: validateTopology,
	});
}
