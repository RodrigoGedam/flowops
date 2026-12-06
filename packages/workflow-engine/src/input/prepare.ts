import type { JsonValue } from "../graph/types.js";
import type { JsonNode } from "../reader/nodes.js";
import { exceedsCompactSize } from "../validation/compact-size.js";
import { toJsonValue } from "../validation/json-value.js";
import { checkInputContent, type InputContentError } from "./content.js";

// ENG-P07: 256 KB do JSON compacto que será gravado, medidos depois do leitor.
export const MAX_INPUT_BYTES = 262_144;

export type PrepareInputResult =
	| { ok: true; value: JsonValue }
	| { ok: false; code: "input_too_large" }
	| { ok: false; code: "input_invalid"; errors: InputContentError[] };

// Confere o input do disparo já lido (a profundidade, ENG-P14, é do leitor) e o
// converte no valor que será gravado. A ordem é a da ENG-P12: o tamanho vem antes
// do conteúdo, então um input grande demais e com U+0000 dá `input_too_large`.
// O tamanho é medido no nó, sem montar o valor: um input recusado não chega a
// virar objeto.
export function prepareInput(root: JsonNode): PrepareInputResult {
	if (exceedsCompactSize(root, MAX_INPUT_BYTES))
		return { ok: false, code: "input_too_large" };
	// P10 e P11 são avaliadas juntas: os dois erros voltam na mesma resposta.
	const errors = checkInputContent(root);
	if (errors.length > 0) return { ok: false, code: "input_invalid", errors };
	return { ok: true, value: toJsonValue(root) };
}
