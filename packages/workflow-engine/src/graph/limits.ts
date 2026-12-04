export const DEFAULT_MAX_NODES = 50;
export const DEFAULT_MAX_EDGES = 100;

export interface GraphStructureOptions {
	maxNodes?: number;
	maxEdges?: number;
}

export function resolveGraphLimits({
	maxNodes = DEFAULT_MAX_NODES,
	maxEdges = DEFAULT_MAX_EDGES,
}: GraphStructureOptions): Required<GraphStructureOptions> {
	if (!Number.isSafeInteger(maxNodes) || maxNodes < 1)
		throw new RangeError("maxNodes must be a positive safe integer");
	if (!Number.isSafeInteger(maxEdges) || maxEdges < 1)
		throw new RangeError("maxEdges must be a positive safe integer");
	return { maxNodes, maxEdges };
}
