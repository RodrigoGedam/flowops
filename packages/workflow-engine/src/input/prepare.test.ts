import { expect, it } from "vitest";
import { prepareInput, readJson } from "../index.js";

// O papel de quem chama: ler o input com o limite de 32 níveis (ENG-P14).
function prepare(text: string) {
	const parsed = readJson(text, { mode: "document", maxDepth: 32 });
	if (!parsed.ok) throw new Error("Expected input accepted by the reader");
	return prepareInput(parsed.node);
}

function padding(letters: number, extra = ""): string {
	return '{"padding":"' + "a".repeat(letters) + extra + '"}';
}

it("ENG-P07 accepts 262,130 letters and rejects 262,131", () => {
	// 2 chaves + 9 do nome + 1 dois-pontos + 2 aspas = 14 bytes além das letras.
	const accepted = prepare(padding(262_130));
	expect(accepted).toStrictEqual({
		ok: true,
		value: { padding: "a".repeat(262_130) },
	});
	expect(prepare(padding(262_131))).toStrictEqual({
		ok: false,
		code: "input_too_large",
	});
});

it("measures the compact form, not the received text", () => {
	// Espaços fora das strings não contam: o texto tem mais de 262.144 bytes, mas o
	// JSON compacto tem exatamente o limite.
	const spaced = "  " + padding(262_130).replace(":", " : ") + "  ";
	expect(prepare(spaced).ok).toBe(true);
	// O escape conta como gravado: U+0000 vira `\u0000`, 6 bytes. Com 262.124
	// letras, o tamanho cabe e a recusa é do conteúdo; com uma letra a mais, não cabe.
	expect(prepare(padding(262_124, "\\u0000"))).toMatchObject({
		ok: false,
		code: "input_invalid",
	});
	expect(prepare(padding(262_125, "\\u0000"))).toMatchObject({
		ok: false,
		code: "input_too_large",
	});
});

it("checks the size before the content (ENG-P12)", () => {
	expect(prepare(padding(262_131, "\\u0000"))).toStrictEqual({
		ok: false,
		code: "input_too_large",
	});
});

it("returns both ENG-P10 and ENG-P11 errors together", () => {
	expect(prepare('{"note":"x\\u0000y","n":9007199254740992}')).toStrictEqual({
		ok: false,
		code: "input_invalid",
		errors: [
			{
				ruleId: "ENG-P10",
				code: "input_unicode_invalid",
				pointer: "/note",
			},
			{
				ruleId: "ENG-P11",
				code: "input_integer_unsafe",
				pointer: "/n",
			},
		],
	});
});

it.each([
	["a string", '"text"', "text"],
	["a number", "9007199254740991", 9007199254740991],
	["a boolean", "false", false],
	["JSON null", "null", null],
])("keeps %s as the stored value", (_name, text, value) => {
	expect(prepare(text)).toStrictEqual({ ok: true, value });
});

it("keeps a __proto__ key as data", () => {
	const result = prepare('{"__proto__":{"admin":true},"x":[1,{}]}');
	if (!result.ok) throw new Error("Expected accepted input");
	const value = result.value as Record<string, unknown>;
	expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
	expect(Object.keys(value)).toStrictEqual(["__proto__", "x"]);
	expect(Object.getOwnPropertyDescriptor(value, "__proto__")?.value).toEqual({
		admin: true,
	});
	expect(value["x"]).toStrictEqual([1, {}]);
});
