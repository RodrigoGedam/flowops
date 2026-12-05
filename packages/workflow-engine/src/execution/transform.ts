import type { JsonValue, TransformConfig } from "../graph/types.js";
import { resolvePath, type PathContext } from "./path.js";

export type TransformPathMissing = {
	status: "failed";
	code: "transform_path_missing";
	field: string;
	path: string;
};

type TransformResult =
	| { status: "succeeded"; output: Record<string, JsonValue> }
	| TransformPathMissing;

export function executeTransform(
	config: TransformConfig,
	context: PathContext,
): TransformResult {
	const entries: [string, JsonValue][] = [];
	// Como em Object.keys, índices de array vêm em ordem crescente e as demais chaves
	// seguem a inserção. Essa é a ordem do grafo tipado, pois o texto original não chega aqui.
	for (const [field, source] of Object.entries(config.mapping)) {
		if ("value" in source) {
			entries.push([field, source.value]);
			continue;
		}
		const { path } = source;
		const resolved = resolvePath(path, context);
		if (!resolved.present)
			return {
				status: "failed",
				code: "transform_path_missing",
				field,
				path,
			};
		entries.push([field, resolved.value]);
	}

	// Object.fromEntries cria propriedades próprias, inclusive __proto__.
	return { status: "succeeded", output: Object.fromEntries(entries) };
}
