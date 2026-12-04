import type { StructuralGraph } from "../graph/types.js";
import { ValidationErrors, type GraphValidationError } from "./errors.js";

/** O sucesso cobre V01–V10. Publicação e execução exigem o futuro validateGraph completo. */
export type GraphStructureResult =
	| { ok: false; errors: GraphValidationError[] }
	| { ok: true; graph: StructuralGraph };

interface GraphPhases<Document> {
	document: (errors: ValidationErrors) => Document | undefined;
	limits: (document: Document, errors: ValidationErrors) => void;
	structure: (
		document: Document,
		errors: ValidationErrors,
	) => () => StructuralGraph;
}

export function runGraphPhases<Document>(
	phases: GraphPhases<Document>,
): GraphStructureResult {
	const errors = new ValidationErrors();
	// As próximas fases precisam das listas tipadas e só devem percorrer grafos dentro dos limites.
	const document = phases.document(errors);
	if (document === undefined) return { ok: false, errors: errors.ordered() };
	phases.limits(document, errors);
	if (errors.hasErrors) return { ok: false, errors: errors.ordered() };

	// Os defeitos de estrutura podem tornar a topologia indefinida. A 2.1c decide aqui
	// se pode verificá-la, enquanto a construção do resultado exige todas as regras aplicáveis.
	const buildGraph = phases.structure(document, errors);
	if (errors.hasErrors) return { ok: false, errors: errors.ordered() };
	return { ok: true, graph: buildGraph() };
}
