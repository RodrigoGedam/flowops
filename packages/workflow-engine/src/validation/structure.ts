import {
	NODE_TYPES,
	type GraphNodeType,
	type StructuralGraph,
} from "../graph/types.js";
import type { JsonObject } from "../reader/nodes.js";
import type { GraphDocument } from "./document.js";
import type { ValidationErrors } from "./errors.js";
import { objectFields, usableId } from "./fields.js";

export function validateStructure(
	document: GraphDocument,
	errors: ValidationErrors,
): () => StructuralGraph {
	const nodeIds = new Set<string>();
	const edgeIds = new Set<string>();
	const nodes: [id: string, type: GraphNodeType, config: JsonObject][] = [];
	const edges: [
		id: string,
		source: string,
		target: string,
		sourceOutput: string | undefined,
	][] = [];

	for (const [index, node] of document.nodes.entries()) {
		const fields = objectFields(node);
		const nodeId = usableId(fields?.get("id"));
		const type = fields?.get("type");
		const config = fields?.get("config");
		const pointer = `/nodes/${index}`;

		// Duplicados e referências usam todos os IDs utilizáveis, inclusive de nós reprovados.
		if (nodeId !== undefined) {
			if (nodeIds.has(nodeId))
				errors.add("ENG-V07", { nodeId, pointer }, index);
			nodeIds.add(nodeId);
		}
		if (
			nodeId === undefined ||
			fields?.size !== 3 ||
			type?.kind !== "string" ||
			config?.kind !== "object"
		) {
			errors.add(
				"ENG-V05",
				nodeId ? { nodeId, pointer } : { pointer },
				index,
			);
			continue;
		}
		const nodeType = NODE_TYPES.find((known) => known === type.value);
		if (nodeType === undefined) {
			errors.add("ENG-V09", { nodeId }, index);
			continue;
		}
		nodes.push([nodeId, nodeType, config]);
	}

	for (const [index, edge] of document.edges.entries()) {
		const fields = objectFields(edge);
		const edgeId = usableId(fields?.get("id"));
		const source = usableId(fields?.get("source"));
		const target = usableId(fields?.get("target"));
		const sourceOutput = fields?.get("sourceOutput");
		const pointer = `/edges/${index}`;

		if (edgeId !== undefined) {
			if (edgeIds.has(edgeId))
				errors.add("ENG-V08", { edgeId, pointer }, index);
			edgeIds.add(edgeId);
		}
		if (
			edgeId === undefined ||
			source === undefined ||
			target === undefined ||
			fields?.size !== (sourceOutput === undefined ? 3 : 4) ||
			(sourceOutput !== undefined && sourceOutput.kind !== "string")
		) {
			errors.add(
				"ENG-V06",
				edgeId ? { edgeId, pointer } : { pointer },
				index,
			);
			continue;
		}
		if (!nodeIds.has(source) || !nodeIds.has(target))
			errors.add("ENG-V10", { edgeId }, index);
		edges.push([edgeId, source, target, sourceOutput?.value]);
	}

	return () => ({
		schemaVersion: 1,
		nodes: nodes.map(([id, type, config]) => ({ id, type, config })),
		edges: edges.map(([id, source, target, sourceOutput]) => ({
			id,
			source,
			target,
			...(sourceOutput === undefined ? {} : { sourceOutput }),
		})),
	});
}
