import {
	NODE_TYPES,
	type GraphEdge,
	type GraphNode,
	type GraphNodeType,
	type StructuralGraph,
} from "../graph/types.js";
import type { JsonNode, JsonObject } from "../reader/nodes.js";
import type { GraphDocument } from "./document.js";
import type { ValidationErrors } from "./errors.js";
import { objectFields, usableId } from "./fields.js";
import { toJsonValue } from "./json-value.js";

interface NodeLocation {
	index: number;
	id: string;
	rawType: JsonNode | undefined;
}

export type StructureNode = NodeLocation &
	(
		| { failedRule: undefined; type: GraphNodeType; config: JsonObject }
		| { failedRule: "ENG-V05" | "ENG-V09"; config: JsonNode | undefined }
	);

export interface StructureEdge extends Omit<GraphEdge, "sourceOutput"> {
	index: number;
	sourceOutput?: string;
}

export interface Structure {
	nodes: StructureNode[];
	edges: StructureEdge[];
}

export function validateStructure(
	document: GraphDocument,
	errors: ValidationErrors,
): Structure {
	const nodeIds = new Set<string>();
	const edgeIds = new Set<string>();
	const nodes: StructureNode[] = [];
	const edges: StructureEdge[] = [];

	for (const [index, node] of document.nodes.entries()) {
		const fields = objectFields(node);
		const nodeId = usableId(fields?.get("id"));
		const rawType = fields?.get("type");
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
			rawType?.kind !== "string" ||
			config?.kind !== "object"
		) {
			errors.add(
				"ENG-V05",
				nodeId ? { nodeId, pointer } : { pointer },
				index,
			);
			if (nodeId !== undefined)
				nodes.push({
					index,
					id: nodeId,
					rawType,
					config,
					failedRule: "ENG-V05",
				});
			continue;
		}
		const nodeType = NODE_TYPES.find((known) => known === rawType.value);
		if (nodeType === undefined) {
			errors.add("ENG-V09", { nodeId }, index);
			nodes.push({
				index,
				id: nodeId,
				rawType,
				config,
				failedRule: "ENG-V09",
			});
			continue;
		}
		nodes.push({
			index,
			id: nodeId,
			rawType,
			config,
			failedRule: undefined,
			type: nodeType,
		});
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
		edges.push({
			index,
			id: edgeId,
			source,
			target,
			...(sourceOutput === undefined
				? {}
				: { sourceOutput: sourceOutput.value }),
		});
	}

	return { nodes, edges };
}

export function buildStructuralGraph({
	nodes,
	edges,
}: Structure): StructuralGraph {
	return {
		schemaVersion: 1,
		nodes: nodes
			.filter((node) => node.failedRule === undefined)
			.map(({ id, type, config }) => {
				// A fase 3 já verificou a forma da config e a segurança de seus literais.
				return { id, type, config: toJsonValue(config) } as GraphNode;
			}),
		edges: edges.map(({ id, source, target, sourceOutput }) => ({
			id,
			source,
			target,
			...(sourceOutput === "true" || sourceOutput === "false"
				? { sourceOutput }
				: {}),
		})),
	};
}
