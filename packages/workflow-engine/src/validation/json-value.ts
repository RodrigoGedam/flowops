import type { JsonValue } from "../graph/types.js";
import type { JsonArray, JsonNode, JsonObject } from "../reader/nodes.js";

type PendingContainer =
	| { kind: "array"; input: JsonArray; output: JsonValue[] }
	| { kind: "object"; input: JsonObject; output: Record<string, JsonValue> };

function createValue(node: JsonNode, pending: PendingContainer[]): JsonValue {
	if (node.kind === "object") {
		const output: Record<string, JsonValue> = {};
		pending.push({ kind: "object", input: node, output });
		return output;
	}
	if (node.kind === "array") {
		const output: JsonValue[] = [];
		pending.push({ kind: "array", input: node, output });
		return output;
	}
	return node.value;
}

export function toJsonValue(root: JsonNode): JsonValue {
	const pending: PendingContainer[] = [];
	const result = createValue(root, pending);
	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		if (item.kind === "array") {
			for (const node of item.input.items)
				item.output.push(createValue(node, pending));
		} else {
			for (const { name, value } of item.input.members) {
				// Uma propriedade própria preserva __proto__ como dado sem acionar seu setter.
				Object.defineProperty(item.output, name, {
					value: createValue(value, pending),
					enumerable: true,
					writable: true,
					configurable: true,
				});
			}
		}
	}
	return result;
}
