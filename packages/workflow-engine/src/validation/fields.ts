import type { JsonNode } from "../reader/nodes.js";

export function objectFields(
	node: JsonNode | undefined,
): Map<string, JsonNode> | undefined {
	if (node?.kind !== "object") return undefined;
	return new Map(node.members.map(({ name, value }) => [name, value]));
}

export function usableId(node: JsonNode | undefined): string | undefined {
	// O ID pode ser usado mesmo quando os demais campos da entidade estão inválidos.
	if (node?.kind === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(node.value))
		return node.value;
	return undefined;
}
