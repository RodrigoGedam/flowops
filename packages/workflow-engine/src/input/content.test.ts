import { expect, it } from "vitest";
import { checkInputContent, readJson } from "../index.js";

function check(text: string) {
	const parsed = readJson(text, { mode: "document", maxDepth: 32 });
	if (!parsed.ok) throw new Error("Expected input accepted by the reader");
	return checkInputContent(parsed.node);
}

const unicode = { ruleId: "ENG-P10", code: "input_unicode_invalid" };
const integer = { ruleId: "ENG-P11", code: "input_integer_unsafe" };

it("returns both specification errors in P10 then P11 order", () => {
	expect(check('{"note":"x\\u0000y","n":9007199254740992}')).toStrictEqual([
		{ ...unicode, pointer: "/note" },
		{ ...integer, pointer: "/n" },
	]);
	expect(check('{"n":9007199254740992,"note":"x\\u0000y"}')).toStrictEqual([
		{ ...unicode, pointer: "/note" },
		{ ...integer, pointer: "/n" },
	]);
});

it("points to each first violation depth-first in document order with escaped path segments", () => {
	const text =
		'{"10":[{"a~/":{"value":"\\ud800","n":9007199254740991.1}}],"2":{"later":"\\u0000","n":1e400}}';
	expect(check(text)).toStrictEqual([
		{ ...unicode, pointer: "/10/0/a~0~1/value" },
		{ ...integer, pointer: "/10/0/a~0~1/n" },
	]);
});

it("points to the containing object for a bad key before that member's descendants", () => {
	expect(
		check(
			'{"a~/":[{"bad\\u0000key":{"nested":"\\ud800"},"later":"\\u0000"}]}',
		),
	).toStrictEqual([{ ...unicode, pointer: "/a~0~1/0" }]);
	expect(check('{"\\udc00":1}')).toStrictEqual([{ ...unicode, pointer: "" }]);
	expect(check('"\\ud800"')).toStrictEqual([{ ...unicode, pointer: "" }]);
});

it("accepts valid Unicode, the bounds, zero and tiny numbers with very large exponents", () => {
	const exponent = "9".repeat(1000);
	const text =
		'{"face":"\\ud83d\\ude00","text":"\\\\u0000","numbers":[9007199254740991,-9007199254740991,9.007199254740991e15,0e' +
		exponent +
		",1e-" +
		exponent +
		"]}";
	expect(check(text)).toStrictEqual([]);
});

it.each([
	"9007199254740991.1",
	"9.007199254740992e15",
	"-9007199254740992",
	"1e400",
	"1e" + "9".repeat(1000),
])("ENG-P11 rejects decimal with %s token", (token) =>
	expect(check('{"n":' + token + "}")).toStrictEqual([
		{ ...integer, pointer: "/n" },
	]),
);
