import { Buffer } from "node:buffer";
import type { JsonNode } from "../reader/nodes.js";

export function exceedsCompactSize(root: JsonNode, maxBytes: number): boolean {
	let bytes = 0;
	const pending = [root];
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		// O limite vale para o JSON compacto que será armazenado. Cada contêiner soma
		// seus delimitadores e separadores, e stringify escapa e formata só os escalares.
		switch (node.kind) {
			case "object":
				bytes += 2 + Math.max(0, node.members.length - 1);
				for (const { name, value } of node.members) {
					bytes += Buffer.byteLength(JSON.stringify(name)) + 1;
					pending.push(value);
				}
				break;
			case "array":
				bytes += 2 + Math.max(0, node.items.length - 1);
				for (const item of node.items) pending.push(item);
				break;
			default:
				bytes += Buffer.byteLength(JSON.stringify(node.value));
		}
		if (bytes > maxBytes) return true;
	}
	return false;
}
