export const DEFAULT_MAX_NODES = 50;
export const DEFAULT_MAX_EDGES = 100;
export const DEFAULT_MAX_NODE_CONFIG_BYTES = 8192;

export interface GraphStructureOptions {
	// A aplicação informa a política do ambiente ao validar o grafo. Não há valor padrão
	// porque um padrão escolheria em silêncio uma política de segurança.
	faultInjectionEnabled: boolean;
	maxNodes?: number;
	maxEdges?: number;
	maxNodeConfigBytes?: number;
}

export function resolveGraphLimits({
	faultInjectionEnabled,
	maxNodes = DEFAULT_MAX_NODES,
	maxEdges = DEFAULT_MAX_EDGES,
	maxNodeConfigBytes = DEFAULT_MAX_NODE_CONFIG_BYTES,
}: GraphStructureOptions): Required<GraphStructureOptions> {
	if (!Number.isSafeInteger(maxNodes) || maxNodes < 1)
		throw new RangeError("maxNodes must be a positive safe integer");
	if (!Number.isSafeInteger(maxEdges) || maxEdges < 1)
		throw new RangeError("maxEdges must be a positive safe integer");
	if (!Number.isSafeInteger(maxNodeConfigBytes) || maxNodeConfigBytes < 1)
		throw new RangeError(
			"maxNodeConfigBytes must be a positive safe integer",
		);
	return { faultInjectionEnabled, maxNodes, maxEdges, maxNodeConfigBytes };
}
