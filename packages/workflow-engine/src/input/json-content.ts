import type { JsonNode } from "../reader/nodes.js";

const MAX_SAFE_DIGITS = "9007199254740991";

function unsafeDecimal(text: string): boolean {
	const [coefficient = "", exponent = "0"] = text.split(/[eE]/, 2);
	const [integer = "", fraction = ""] = coefficient
		.replace(/^-/, "")
		.split(".", 2);
	const digits = integer + fraction;
	const significant = digits.replace(/^0+/, "");
	if (significant === "") return false;

	// Desconta os zeros iniciais e desloca a vírgula só na contagem de dígitos.
	// Só o expoente vira Number. Se ele for enorme, seu sinal decide a comparação.
	const integerDigits =
		integer.length -
		(digits.length - significant.length) +
		Number(exponent);
	if (integerDigits !== MAX_SAFE_DIGITS.length)
		return integerDigits > MAX_SAFE_DIGITS.length;

	// O preenchimento é limitado a 16 dígitos. Na igualdade, qualquer fração
	// diferente de zero ultrapassa o limite, mesmo se Number a arredondaria.
	const whole = significant
		.slice(0, integerDigits)
		.padEnd(integerDigits, "0");
	if (whole !== MAX_SAFE_DIGITS) return whole > MAX_SAFE_DIGITS;
	return /[1-9]/.test(significant.slice(integerDigits));
}

function invalidUnicode(value: string): boolean {
	return value.includes("\0") || !value.isWellFormed();
}

interface Path {
	parent: Path | undefined;
	segment: string | number;
}

function pointerOf(path: Path | undefined): string {
	const segments: string[] = [];
	for (let part = path; part !== undefined; part = part.parent)
		segments.push(
			"/" +
				String(part.segment)
					.replaceAll("~", "~0")
					.replaceAll("/", "~1"),
		);
	return segments.reverse().join("");
}

export function findContentIssues(root: JsonNode): {
	unicode: string | undefined;
	number: string | undefined;
} {
	let unicode: string | undefined;
	let number: string | undefined;
	const pending: { node: JsonNode; path: Path | undefined }[] = [
		{ node: root, path: undefined },
	];

	for (
		let entry = pending.pop();
		entry !== undefined;
		entry = pending.pop()
	) {
		const { node, path } = entry;
		// A chave precede seu valor na leitura e seu erro aponta para o objeto pai.
		if (
			unicode === undefined &&
			typeof path?.segment === "string" &&
			invalidUnicode(path.segment)
		)
			unicode = pointerOf(path.parent);
		if (
			unicode === undefined &&
			node.kind === "string" &&
			invalidUnicode(node.value)
		)
			unicode = pointerOf(path);
		if (
			number === undefined &&
			node.kind === "number" &&
			unsafeDecimal(node.text)
		)
			number = pointerOf(path);
		if (unicode !== undefined && number !== undefined) break;

		// Empilhar do fim para o início preserva a ordem do texto na busca em profundidade.
		if (node.kind === "object") {
			for (let i = node.members.length - 1; i >= 0; i--) {
				const member = node.members[i];
				if (member)
					pending.push({
						node: member.value,
						path: { parent: path, segment: member.name },
					});
			}
		} else if (node.kind === "array") {
			for (let i = node.items.length - 1; i >= 0; i--) {
				const item = node.items[i];
				if (item)
					pending.push({
						node: item,
						path: { parent: path, segment: i },
					});
			}
		}
	}
	return { unicode, number };
}
