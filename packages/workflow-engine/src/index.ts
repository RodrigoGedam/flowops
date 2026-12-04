export type { JsonReadError, JsonReadScope } from "./reader/errors.js";
export type { JsonNode } from "./reader/nodes.js";
export {
	readJson,
	readJsonBytes,
	type JsonReadOptions,
	type JsonReadResult,
} from "./reader/reader.js";
