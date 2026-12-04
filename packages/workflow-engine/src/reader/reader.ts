import { TextDecoder } from "node:util";
import type { JsonReadError, JsonReadScope } from "./errors.js";
import type { JsonArray, JsonNode, JsonObject } from "./nodes.js";
import { tokenize } from "./tokenizer.js";

export type JsonReadOptions =
	| { mode: "document"; maxDepth: number }
	| {
			mode: "envelope";
			defaultMaxDepth: number;
			memberLimits?: ReadonlyMap<string, number>;
	  };

type ReadFailure = { ok: false; error: JsonReadError };
export type JsonReadResult = { ok: true; node: JsonNode } | ReadFailure;

type Frame = {
	depth: number;
	limit: number;
	scope: JsonReadScope;
	segment: string | number | undefined;
} & (
	| { kind: "array"; node: JsonArray; state: "first" | "value" | "separator" }
	| {
			kind: "object";
			node: JsonObject;
			state: "first" | "key" | "colon" | "value" | "separator";
			name: string;
			seen: Set<string>;
	  }
);

function malformed(position: number): ReadFailure {
	return { ok: false, error: { kind: "malformed", position } };
}

function escapeSegment(segment: string): string {
	return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

function duplicatePointer(stack: Frame[], name: string): string {
	const parts: string[] = [];
	// Cada quadro guarda apenas o segmento que o abriu. As raízes de escopo não têm segmento.
	for (const { segment } of stack) {
		if (segment !== undefined)
			parts.push("/", escapeSegment(String(segment)));
	}
	parts.push("/", escapeSegment(name));
	return parts.join("");
}

function assertDepthLimit(limit: number, option: string): void {
	if (!Number.isSafeInteger(limit) || limit < 0)
		throw new RangeError(`${option} must be a non-negative safe integer`);
}

function checkedDefaultLimit(options: JsonReadOptions): number {
	// Opções inválidas são erros do chamador, mesmo se o documento não usar o limite.
	if (options.mode === "document") {
		assertDepthLimit(options.maxDepth, "maxDepth");
		return options.maxDepth;
	}
	assertDepthLimit(options.defaultMaxDepth, "defaultMaxDepth");
	if (options.memberLimits) {
		for (const limit of options.memberLimits.values())
			assertDepthLimit(limit, "memberLimits value");
	}
	return options.defaultMaxDepth;
}

export function readJson(
	source: string,
	options: JsonReadOptions,
): JsonReadResult {
	return readJsonText(source, options, checkedDefaultLimit(options));
}

function readJsonText(
	source: string,
	options: JsonReadOptions,
	defaultLimit: number,
): JsonReadResult {
	const documentScope = { kind: "document" } as const;
	// JSON.parse sobrescreve nomes repetidos. A pilha explícita permite limitar a profundidade
	// antes de abrir cada contêiner e evita depender da pilha de chamadas do Node.
	const stack: Frame[] = [];
	let root: JsonNode | undefined;
	for (const token of tokenize(source)) {
		const parent = stack.at(-1);
		if (token.kind === "malformed" || (!parent && root))
			return malformed(token.start);

		if (token.kind === "]" || token.kind === "}") {
			const expected = parent?.kind === "array" ? "]" : "}";
			if (
				!parent ||
				token.kind !== expected ||
				(parent.state !== "first" && parent.state !== "separator")
			) {
				return malformed(token.start);
			}
			parent.node.end = token.start + 1;
			stack.pop();
			continue;
		}
		if (parent?.state === "separator") {
			if (token.kind !== ",") return malformed(token.start);
			if (parent.kind === "object") parent.state = "key";
			else parent.state = "value";
			continue;
		}
		if (parent?.kind === "object") {
			if (parent.state === "first" || parent.state === "key") {
				if (token.kind !== "string") return malformed(token.start);
				// Compara o nome já decodificado: "a" e "\u0061" são o mesmo membro.
				if (parent.seen.has(token.value)) {
					return {
						ok: false,
						error: {
							kind: "duplicate_member",
							scope: parent.scope,
							pointer: duplicatePointer(stack, token.value),
						},
					};
				}
				parent.seen.add(token.value);
				parent.name = token.value;
				parent.state = "colon";
				continue;
			}
			if (parent.state === "colon") {
				if (token.kind !== ":") return malformed(token.start);
				parent.state = "value";
				continue;
			}
		}
		let node: JsonNode;
		if (token.kind === "{" || token.kind === "[") {
			const envelopeRoot =
				options.mode === "envelope" && !parent && token.kind === "{";
			const envelopeMember =
				options.mode === "envelope" &&
				parent?.kind === "object" &&
				parent.depth === 0;
			// A raiz do envelope não conta. O contêiner do valor de cada membro começa em 1.
			const depth = envelopeRoot ? 0 : (parent?.depth ?? 0) + 1;
			let scope = parent?.scope ?? documentScope;
			let limit = parent?.limit ?? defaultLimit;
			let segment: Frame["segment"];
			if (envelopeMember) {
				scope = { kind: "member", name: parent.name };
				limit = options.memberLimits?.get(parent.name) ?? defaultLimit;
			} else if (parent) {
				segment =
					parent.kind === "array"
						? parent.node.items.length
						: parent.name;
			}
			// O token de abertura basta para rejeitar o excesso antes de olhar seu conteúdo.
			if (!envelopeRoot && depth > limit)
				return { ok: false, error: { kind: "too_deep", scope } };
			const frame = {
				depth,
				limit,
				scope,
				segment,
				state: "first",
			} as const;
			const span = { start: token.start, end: token.start + 1 };
			if (token.kind === "{") {
				node = { kind: "object", members: [], ...span };
				stack.push({
					...frame,
					kind: "object",
					node,
					name: "",
					seen: new Set(),
				});
			} else {
				node = { kind: "array", items: [], ...span };
				stack.push({ ...frame, kind: "array", node });
			}
		} else if ("end" in token) {
			node = token;
		} else {
			return malformed(token.start);
		}
		if (parent) {
			if (parent.kind === "object")
				parent.node.members.push({ name: parent.name, value: node });
			else parent.node.items.push(node);
			parent.state = "separator";
		} else {
			root = node;
		}
	}
	return root && stack.length === 0
		? { ok: true, node: root }
		: malformed(source.length);
}

export function readJsonBytes(
	bytes: Uint8Array,
	options: JsonReadOptions,
): JsonReadResult {
	const defaultLimit = checkedDefaultLimit(options);
	let source: string;
	try {
		// Preserva o BOM para o leitor recusá-lo e valida todos os bytes antes de ler tokens.
		source = new TextDecoder("utf-8", {
			fatal: true,
			ignoreBOM: true,
		}).decode(bytes);
	} catch {
		return { ok: false, error: { kind: "malformed" } };
	}
	return readJsonText(source, options, defaultLimit);
}
