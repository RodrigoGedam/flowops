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
import { validateReferences } from "./references.js";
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

// Etapa interna, com as fases 1 a 3, fora das exportações públicas: um sucesso dela ainda
// admite ciclo, nó solto ou referência inválida, e quem a chamasse poderia publicar o grafo.
export function validateGraphStructure(
	root: JsonNode,
	options: GraphStructureOptions,
): GraphStructureResult {
	return runGraphPhases(structuralPhases(root, options));
}

// Fases 1 a 5. Só o sucesso daqui autoriza publicar.
export function validateGraph(
	root: JsonNode,
	options: GraphStructureOptions,
): GraphStructureResult {
	return runGraphPhases({
		...structuralPhases(root, options),
		topology: validateTopology,
		references: validateReferences,
	});
}
