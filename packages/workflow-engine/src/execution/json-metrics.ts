import { Buffer } from "node:buffer";
import type { JsonValue } from "../graph/types.js";

export function exceedsDepth(root: JsonValue, maxDepth: number): boolean {
	// A pilha explícita evita recursão e o laço para no primeiro contêiner além do limite.
	const pending = [{ value: root, parentDepth: 0 }];
	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		const { value, parentDepth } = item;
		if (value === null || typeof value !== "object") continue;
		const depth = parentDepth + 1;
		if (depth > maxDepth) return true;
		for (const child of Array.isArray(value) ? value : Object.values(value))
			pending.push({ value: child, parentDepth: depth });
	}
	return false;
}

export function exceedsCompactSize(root: JsonValue, maxBytes: number): boolean {
	let bytes = 0;
	const pending = [root];
	for (
		let value = pending.pop();
		value !== undefined;
		value = pending.pop()
	) {
		// A cota limita os bytes UTF-8 armazenados. Um caractere pode ocupar vários bytes.
		if (value === null || typeof value !== "object") {
			bytes += Buffer.byteLength(JSON.stringify(value));
		} else if (Array.isArray(value)) {
			bytes += 2 + Math.max(0, value.length - 1);
			if (bytes > maxBytes) return true;
			for (const child of value) pending.push(child);
		} else {
			const entries = Object.entries(value);
			bytes += 2 + Math.max(0, entries.length - 1);
			if (bytes > maxBytes) return true;
			for (const [key, child] of entries) {
				bytes += Buffer.byteLength(JSON.stringify(key)) + 1;
				if (bytes > maxBytes) return true;
				pending.push(child);
			}
		}
		if (bytes > maxBytes) return true;
	}
	return false;
}

function invalidUnicode(text: string): boolean {
	return text.includes("\0") || !text.isWellFormed();
}

export function hasInvalidUnicode(root: JsonValue): boolean {
	const pending = [root];
	for (
		let value = pending.pop();
		value !== undefined;
		value = pending.pop()
	) {
		if (typeof value === "string" && invalidUnicode(value)) return true;
		if (value === null || typeof value !== "object") continue;
		if (Array.isArray(value)) {
			for (const child of value) pending.push(child);
		} else {
			for (const [key, child] of Object.entries(value)) {
				if (invalidUnicode(key)) return true;
				pending.push(child);
			}
		}
	}
	return false;
}
