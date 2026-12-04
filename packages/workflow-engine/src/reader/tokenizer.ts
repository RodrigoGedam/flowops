import type { JsonScalar } from "./nodes.js";

type MalformedToken = { kind: "malformed"; start: number };
type Token =
	| JsonScalar
	| MalformedToken
	| { kind: "{" | "}" | "[" | "]" | ":" | ","; start: number };

const SIMPLE_ESCAPES: Partial<Record<string, string>> = {
	'"': '"',
	"\\": "\\",
	"/": "/",
	b: "\b",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "\t",
};

function hexCodeUnit(source: string, start: number): number {
	const digits = source.slice(start, start + 4);
	return /^[0-9a-fA-F]{4}$/.test(digits) ? Number.parseInt(digits, 16) : NaN;
}

function readString(
	source: string,
	start: number,
): Extract<JsonScalar, { kind: "string" }> | MalformedToken {
	const parts: string[] = [];
	let chunkStart = start + 1;
	let cursor = chunkStart;
	while (cursor < source.length) {
		const character = source[cursor];
		if (character === '"') {
			parts.push(source.slice(chunkStart, cursor));
			return {
				kind: "string",
				value: parts.join(""),
				start,
				end: cursor + 1,
			};
		}
		if (source.charCodeAt(cursor) < 0x20)
			return { kind: "malformed", start: cursor };
		if (character !== "\\") {
			cursor++;
			continue;
		}

		// Agrupa trechos para construir a string em tempo linear, mesmo com muitos escapes.
		parts.push(source.slice(chunkStart, cursor));
		const escapeStart = cursor;
		const escape = source.charAt(cursor + 1);
		cursor += 2;
		if (escape === "u") {
			const code = hexCodeUnit(source, cursor);
			if (Number.isNaN(code))
				return { kind: "malformed", start: escapeStart };
			cursor += 4;
			// O jsonb da versão publicada exige que substitutos escapados formem um par.
			if (code >= 0xd800 && code <= 0xdbff) {
				const low = hexCodeUnit(source, cursor + 2);
				if (
					!source.startsWith("\\u", cursor) ||
					!(low >= 0xdc00 && low <= 0xdfff)
				) {
					return { kind: "malformed", start: escapeStart };
				}
				parts.push(String.fromCharCode(code, low));
				cursor += 6;
			} else {
				if (code >= 0xdc00 && code <= 0xdfff)
					return { kind: "malformed", start: escapeStart };
				parts.push(String.fromCharCode(code));
			}
		} else {
			const decoded = SIMPLE_ESCAPES[escape];
			if (decoded === undefined)
				return { kind: "malformed", start: escapeStart };
			parts.push(decoded);
		}
		chunkStart = cursor;
	}
	return { kind: "malformed", start: cursor };
}

export function* tokenize(source: string): Generator<Token> {
	const number = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
	let start = 0;
	while (start < source.length) {
		const character = source[start];
		switch (character) {
			case " ":
			case "\t":
			case "\n":
			case "\r":
				start++;
				continue;
			case "{":
			case "}":
			case "[":
			case "]":
			case ":":
			case ",":
				yield { kind: character, start };
				start++;
				continue;
			case '"': {
				const token = readString(source, start);
				yield token;
				if (token.kind === "malformed") return;
				start = token.end;
				continue;
			}
		}
		if (source.startsWith("null", start)) {
			yield { kind: "null", value: null, start, end: start + 4 };
			start += 4;
			continue;
		}
		const isTrue = source.startsWith("true", start);
		if (isTrue || source.startsWith("false", start)) {
			const end = start + (isTrue ? 4 : 5);
			yield { kind: "boolean", value: isTrue, start, end };
			start = end;
			continue;
		}
		number.lastIndex = start;
		const text = number.exec(source)?.[0];
		if (text === undefined) {
			// Um BOM fora de uma string não faz parte dos tokens ou espaços JSON.
			yield { kind: "malformed", start };
			return;
		}
		const end = start + text.length;
		// Number pode arredondar ou transbordar. As validações numéricas usam o token original.
		yield { kind: "number", text, value: Number(text), start, end };
		start = end;
	}
}
