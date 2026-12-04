import type { JsonObject } from "../reader/nodes.js";

export const NODE_TYPES = [
	"manual_trigger",
	"condition",
	"transform",
	"fault_injection",
] as const;

export type GraphNodeType = (typeof NODE_TYPES)[number];

export interface GraphNode {
	id: string;
	type: GraphNodeType;
	/** Referência ao objeto da árvore do leitor. */
	config: JsonObject;
}

export interface GraphEdge {
	id: string;
	source: string;
	target: string;
	sourceOutput?: string;
}

export interface StructuralGraph {
	schemaVersion: 1;
	nodes: GraphNode[];
	edges: GraphEdge[];
}
