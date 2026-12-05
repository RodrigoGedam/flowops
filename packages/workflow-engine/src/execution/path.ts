import type { JsonValue } from "../graph/types.js";
import { isPathSegment } from "../validation/fields.js";

const ARRAY_INDEX = /^(?:0|[1-9][0-9]*)$/;

export interface PathContext {
	input: JsonValue;
	stepOutputs: ReadonlyMap<string, JsonValue>;
}

// Null é um valor JSON presente; a variante de ausência representa uma chave que não foi lida.
export type PathResolution =
	{ present: true; value: JsonValue } | { present: false };

export function resolvePath(
	path: string,
	context: PathContext,
): PathResolution {
	const segments = path.split(".");
	let value: JsonValue | undefined = context.input;
	if (segments[0] === "$steps") {
		const [, id] = segments.splice(0, 2);
		if (id === undefined || id.length > 64 || !isPathSegment(id))
			return { present: false };
		value = context.stepOutputs.get(id);
	}

	for (const segment of segments) {
		if (
			!isPathSegment(segment) ||
			value === null ||
			typeof value !== "object"
		)
			return { present: false };
		if (Array.isArray(value)) {
			// A grafia decimal canônica impede que 01 seja outro caminho para o índice 1.
			if (!ARRAY_INDEX.test(segment)) return { present: false };
			const index = Number(segment);
			if (index >= value.length || !Object.hasOwn(value, index))
				return { present: false };
			value = value[index];
		} else {
			// O segmento vem do caminho escrito no grafo. Sem Object.hasOwn, constructor ou
			// __proto__ poderiam alcançar o protótipo e expor objetos internos do runtime como dados.
			if (!Object.hasOwn(value, segment)) return { present: false };
			value = value[segment];
		}
	}
	return value === undefined ? { present: false } : { present: true, value };
}
