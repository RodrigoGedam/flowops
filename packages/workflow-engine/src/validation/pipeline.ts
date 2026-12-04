import type { StructuralGraph } from "../graph/types.js";
import { ValidationErrors, type GraphValidationError } from "./errors.js";

/**
 * No validateGraph, o sucesso cobre as fases 1 a 5 e é o que autoriza publicar. A etapa
 * interna validateGraphStructure usa o mesmo tipo, mas para na fase 3.
 */
export type GraphStructureResult =
	| { ok: false; errors: GraphValidationError[] }
	| { ok: true; graph: StructuralGraph };

export interface GraphPhases<Document, Structure> {
	document: (errors: ValidationErrors) => Document | undefined;
	limits: (document: Document, errors: ValidationErrors) => void;
	structure: (document: Document, errors: ValidationErrors) => Structure;
	topology?: (structure: Structure, errors: ValidationErrors) => void;
	references?: (structure: Structure, errors: ValidationErrors) => void;
	buildGraph: (structure: Structure) => StructuralGraph;
}

export function runGraphPhases<Document, Structure>(
	phases: GraphPhases<Document, Structure>,
): GraphStructureResult {
	const errors = new ValidationErrors();
	// As próximas fases precisam das listas tipadas e só devem percorrer grafos dentro dos limites.
	const document = phases.document(errors);
	if (document === undefined) return { ok: false, errors: errors.ordered() };
	phases.limits(document, errors);
	if (errors.hasErrors) return { ok: false, errors: errors.ordered() };

	// Um tipo desconhecido ainda pode ser alcançável. Referências exigem as fases anteriores válidas.
	const structure = phases.structure(document, errors);
	if (phases.topology && !errors.blocksTopology)
		phases.topology(structure, errors);
	if (phases.references && !errors.hasErrors)
		phases.references(structure, errors);
	if (errors.hasErrors) return { ok: false, errors: errors.ordered() };
	return { ok: true, graph: phases.buildGraph(structure) };
}
