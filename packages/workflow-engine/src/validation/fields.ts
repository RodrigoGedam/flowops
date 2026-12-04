import type { JsonNode } from "../reader/nodes.js";

const NODE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SEGMENT = /^[A-Za-z0-9_-]+$/;

export function objectFields(
	node: JsonNode | undefined,
): Map<string, JsonNode> | undefined {
	if (node?.kind !== "object") return undefined;
	return new Map(node.members.map(({ name, value }) => [name, value]));
}

export function usableId(node: JsonNode | undefined): string | undefined {
	// O ID pode ser usado mesmo quando os demais campos da entidade estão inválidos.
	if (node?.kind === "string" && NODE_ID.test(node.value)) return node.value;
	return undefined;
}

export function isPathSegment(text: string): boolean {
	return SEGMENT.test(text);
}

export function validPath(node: JsonNode | undefined): boolean {
	if (node?.kind !== "string") return false;
	const segments = node.value.split(".");
	// Aqui basta a sintaxe de $steps. Existência e ancestralidade dependem da topologia,
	// por isso são conferidas só na fase 5 (V26), num grafo sem erros.
	if (segments[0] === "$steps") {
		const id = segments[1];
		return (
			id !== undefined &&
			NODE_ID.test(id) &&
			segments.slice(2).every(isPathSegment)
		);
	}
	return segments.every(isPathSegment);
}
