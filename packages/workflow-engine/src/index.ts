export {
	DEFAULT_MAX_EDGES,
	DEFAULT_MAX_NODE_CONFIG_BYTES,
	DEFAULT_MAX_NODES,
	type GraphStructureOptions,
} from "./graph/limits.js";
export type {
	GraphEdge,
	GraphNode,
	GraphNodeType,
	StructuralGraph,
} from "./graph/types.js";
export type { JsonReadError, JsonReadScope } from "./reader/errors.js";
export type { JsonNode } from "./reader/nodes.js";
export {
	readJson,
	readJsonBytes,
	type JsonReadOptions,
	type JsonReadResult,
} from "./reader/reader.js";
export type {
	GraphValidationCode,
	GraphValidationError,
	GraphValidationRuleId,
} from "./validation/errors.js";
export type { GraphStructureResult } from "./validation/pipeline.js";
export { validateGraphStructure } from "./validation/validate.js";
