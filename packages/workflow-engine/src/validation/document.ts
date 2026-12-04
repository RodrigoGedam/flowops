import type { GraphStructureOptions } from "../graph/limits.js";
import type { JsonNode } from "../reader/nodes.js";
import type { ValidationErrors } from "./errors.js";
import { objectFields, usableId } from "./fields.js";

export interface GraphDocument {
	nodes: JsonNode[];
	edges: JsonNode[];
}

export function validateDocument(
	root: JsonNode,
	errors: ValidationErrors,
): GraphDocument | undefined {
	const fields = objectFields(root);
	if (!fields) {
		errors.add("ENG-V01", { pointer: "" });
		return undefined;
	}

	const version = fields.get("schemaVersion");
	const nodes = fields.get("nodes");
	const edges = fields.get("edges");

	if (version?.kind !== "number") {
		errors.add("ENG-V01", { pointer: "/schemaVersion" });
	} else if (version.text !== "1") {
		errors.add("ENG-V02", { pointer: "/schemaVersion" });
	}
	if (nodes?.kind !== "array") errors.add("ENG-V01", { pointer: "/nodes" });
	if (edges?.kind !== "array") errors.add("ENG-V01", { pointer: "/edges" });
	for (const name of fields.keys()) {
		if (name === "schemaVersion" || name === "nodes" || name === "edges")
			continue;
		const segment = name.replaceAll("~", "~0").replaceAll("/", "~1");
		errors.add("ENG-V01", { pointer: `/${segment}` });
	}

	if (errors.hasErrors || nodes?.kind !== "array" || edges?.kind !== "array")
		return undefined;
	return { nodes: nodes.items, edges: edges.items };
}

export function validateLimits(
	{ nodes, edges }: GraphDocument,
	{ maxNodes, maxEdges }: Required<GraphStructureOptions>,
	errors: ValidationErrors,
): void {
	if (nodes.length > maxNodes) {
		const nodeId = usableId(objectFields(nodes[maxNodes])?.get("id"));
		errors.add(
			"ENG-V03",
			nodeId ? { nodeId } : { pointer: `/nodes/${maxNodes}` },
			maxNodes,
		);
	}
	if (edges.length > maxEdges) {
		const edgeId = usableId(objectFields(edges[maxEdges])?.get("id"));
		errors.add(
			"ENG-V04",
			edgeId ? { edgeId } : { pointer: `/edges/${maxEdges}` },
			maxEdges,
		);
	}
}
