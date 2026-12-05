import type { JsonValue } from "../graph/types.js";
import {
	exceedsCompactSize,
	exceedsDepth,
	hasInvalidUnicode,
} from "./json-metrics.js";

const MAX_OUTPUT_DEPTH = 32;
const MAX_OUTPUT_BYTES = 65_536;

type OutputErrorCode =
	"output_too_deep" | "output_too_large" | "output_unicode_invalid";

export type OutputResult =
	| { status: "succeeded"; output: JsonValue }
	| { status: "failed"; code: OutputErrorCode };

type JsonObject = Record<string, JsonValue>;
type PendingCopy =
	| { kind: "array"; source: JsonValue[]; target: JsonValue[] }
	| { kind: "object"; source: JsonObject; target: JsonObject };

function createCopy(value: JsonValue, pending: PendingCopy[]): JsonValue {
	if (value === null || typeof value !== "object") return value;
	if (Array.isArray(value)) {
		const target: JsonValue[] = [];
		pending.push({ kind: "array", source: value, target });
		return target;
	}
	const target: JsonObject = {};
	pending.push({ kind: "object", source: value, target });
	return target;
}

function copyOutput(output: JsonValue): JsonValue {
	const pending: PendingCopy[] = [];
	const copy = createCopy(output, pending);
	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		if (item.kind === "array") {
			for (const value of item.source)
				item.target.push(createCopy(value, pending));
		} else {
			for (const [key, value] of Object.entries(item.source)) {
				// A chave __proto__ deve virar dado sem acionar o setter herdado.
				Object.defineProperty(item.target, key, {
					value: createCopy(value, pending),
					enumerable: true,
					writable: true,
					configurable: true,
				});
			}
		}
	}
	return copy;
}

export function checkOutput(output: JsonValue): OutputResult {
	// JSON muito aninhado pode estourar a pilha de consumidores recursivos como
	// JSON.stringify, a serialização entre threads ou a gravação. O laço da T09
	// rejeita esse valor antes das outras checagens e de qualquer consumidor da saída.
	if (exceedsDepth(output, MAX_OUTPUT_DEPTH))
		return { status: "failed", code: "output_too_deep" };
	if (exceedsCompactSize(output, MAX_OUTPUT_BYTES))
		return { status: "failed", code: "output_too_large" };
	if (hasInvalidUnicode(output))
		return { status: "failed", code: "output_unicode_invalid" };
	// Depois da cota, o custo da cópia é limitado. Mudar o retorno não altera as fontes.
	return { status: "succeeded", output: copyOutput(output) };
}
