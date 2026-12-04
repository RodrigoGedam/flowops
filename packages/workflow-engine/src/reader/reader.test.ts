import { describe, expect, it, vi } from "vitest";
import {
	readJson,
	readJsonBytes,
	type JsonNode,
	type JsonReadResult,
} from "../index.js";

const documentLimit = { mode: "document", maxDepth: 32 } as const;
const envelopeLimit = {
	mode: "envelope",
	defaultMaxDepth: 38,
	memberLimits: new Map([
		["graph", 38],
		["layout", 32],
	]),
} as const;

function nestedArrays(depth: number): string {
	return "[".repeat(depth) + "0" + "]".repeat(depth);
}

function treeOf(result: JsonReadResult): JsonNode {
	if (!result.ok)
		throw new Error(`Unexpected reader error: ${result.error.kind}`);
	return result.node;
}

function toJs(root: JsonNode): unknown {
	const result: Record<string, unknown> = {};
	const pending: {
		node: JsonNode;
		parent: Record<string, unknown> | unknown[];
		key: string | number;
	}[] = [{ node: root, parent: result, key: "root" }];
	let entry = pending.pop();
	while (entry) {
		const { node, parent, key } = entry;
		let value: unknown;
		switch (node.kind) {
			case "object": {
				const object: Record<string, unknown> = {};
				for (const member of node.members) {
					pending.push({
						node: member.value,
						parent: object,
						key: member.name,
					});
				}
				value = object;
				break;
			}
			case "array": {
				const array: unknown[] = [];
				for (const [index, item] of node.items.entries()) {
					pending.push({ node: item, parent: array, key: index });
				}
				value = array;
				break;
			}
			default:
				value = node.value;
		}
		Object.defineProperty(parent, key, {
			value,
			enumerable: true,
			writable: true,
			configurable: true,
		});
		entry = pending.pop();
	}
	return result.root;
}

describe("JSON grammar", () => {
	it.each([
		"null",
		"true",
		"false",
		"-0",
		"0.1",
		"-12.5E+02",
		"1e-400",
		"1e400",
		'""',
		'"ação 😀"',
		String.raw`"\"\\\/\b\f\n\r\t\u0000\u00Af"`,
		String.raw`"\uD83D\uDE00"`,
		'"\ufeff"',
		"[]",
		"{}",
		' \t[null,false,{"__proto__":[1,"x"],"constructor":true},{}]\r\n',
		'{"2":2,"1":1,"nested":{"a":[{"b":[]}]}}',
	])("matches JSON.parse for %j", (source) => {
		const expected: unknown = JSON.parse(source);
		expect(toJs(treeOf(readJson(source, documentLimit)))).toStrictEqual(
			expected,
		);
	});

	it.each([
		'{"n":}',
		'{"a":1,}',
		"[1,]",
		"[,]",
		"[}",
		"{]",
		"[1}",
		'{"a":1]',
		"]",
		"{1:2}",
		"{null:1}",
		"{[]:1}",
		"[",
		'{"a"',
		'"',
		"{",
		"[1 2]",
		'{"a":1 "b":2}',
		'{"a" 1}',
		"{'a':1}",
		"[01]",
		"-01",
		"+1",
		"1.",
		".1",
		"1e+",
		"1E-",
		"-",
		"NaN",
		"Infinity",
		"/*x*/1",
		"1//x",
		'"\u0000"',
		'"\n"',
		'"\u001f"',
		String.raw`"\v"`,
		String.raw`"\u123"`,
		String.raw`"\u00G0"`,
		"",
		" \r\n\t",
		"true false",
		"{}[]",
		"null\u00a0",
		"\v[]",
		"\f[]",
		"\ufeff{}",
		"tru",
		"False",
		"nullx",
	])("rejects invalid JSON %j", (source) => {
		expect(() => JSON.parse(source) as unknown).toThrow(SyntaxError);
		expect(readJson(source, documentLimit)).toMatchObject({
			ok: false,
			error: { kind: "malformed" },
		});
	});

	it.each([
		String.raw`"\uD800"`,
		String.raw`"\uDFFF"`,
		String.raw`"\uD800\uD800"`,
		String.raw`"\uDBFF\u0041"`,
		String.raw`{"\uDFFF":1}`,
	])("matches JSON.parse for an unpaired surrogate escape %j", (source) => {
		const expected: unknown = JSON.parse(source);
		expect(toJs(treeOf(readJson(source, documentLimit)))).toStrictEqual(
			expected,
		);
	});

	it("keeps key order, decoded strings and exact UTF-16 spans for every kind of value", () => {
		const source = String.raw` { "2" : "😀", "1" : "\u0061", "array" : [ 1.50, true, null, {} ] } `;
		const root = treeOf(readJson(source, documentLimit));
		expect(root.kind).toBe("object");
		if (root.kind !== "object") return;
		expect(root.members.map(({ name }) => name)).toEqual([
			"2",
			"1",
			"array",
		]);
		expect(
			root.members.slice(0, 2).map(({ value }) => value),
		).toMatchObject([
			{ kind: "string", value: "😀" },
			{ kind: "string", value: "a" },
		]);
		const pending: JsonNode[] = [root];
		const slices: string[] = [];
		let node = pending.pop();
		while (node) {
			slices.push(source.slice(node.start, node.end));
			if (node.kind === "object")
				pending.push(
					...node.members.map((member) => member.value).reverse(),
				);
			if (node.kind === "array")
				pending.push(...node.items.slice().reverse());
			node = pending.pop();
		}
		expect(slices).toEqual([
			source.trim(),
			'"😀"',
			String.raw`"\u0061"`,
			"[ 1.50, true, null, {} ]",
			"1.50",
			"true",
			"null",
			"{}",
		]);
	});

	it.each([
		["1.0000000000000001", 1],
		["50000.000000000000001", 50000],
		["-0", -0],
		["1e400", Infinity],
		["9007199254740993", 9007199254740992],
	])("keeps numeric token text %s", (source, value) => {
		expect(treeOf(readJson(source, documentLimit))).toStrictEqual({
			kind: "number",
			text: source,
			value,
			start: 0,
			end: source.length,
		});
	});
});

describe.each([NaN, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])(
	"invalid depth limit %s",
	(limit) => {
		it("throws for maxDepth", () => {
			expect(() =>
				readJson("0", { ...documentLimit, maxDepth: limit }),
			).toThrow(RangeError);
		});
		it("throws for defaultMaxDepth", () => {
			expect(() =>
				readJson("0", { ...envelopeLimit, defaultMaxDepth: limit }),
			).toThrow(RangeError);
		});
		it("throws for a member limit even when the member is absent", () => {
			expect(() =>
				readJson("{}", {
					...envelopeLimit,
					memberLimits: new Map([["unused", limit]]),
				}),
			).toThrow(RangeError);
		});
	},
);

describe("depth and read order", () => {
	it("counts scalars as zero and each array or object as one", () => {
		const zero = { mode: "document", maxDepth: 0 } as const;
		expect(readJson("0", zero).ok).toBe(true);
		for (const source of ["[]", "{}"]) {
			expect(readJson(source, zero)).toEqual({
				ok: false,
				error: { kind: "too_deep", scope: { kind: "document" } },
			});
		}
		expect(readJson('{"a":0}', { ...zero, maxDepth: 1 }).ok).toBe(true);
	});
	it("accepts depth 32 and rejects 33 in document mode", () => {
		expect(readJson(nestedArrays(32), documentLimit).ok).toBe(true);
		expect(readJson(nestedArrays(33), documentLimit)).toEqual({
			ok: false,
			error: { kind: "too_deep", scope: { kind: "document" } },
		});
	});
	it.each([
		["graph", 38],
		["layout", 32],
		["extra", 38],
		["constructor", 38],
	] as const)(
		"applies the limit to the root of the %s value",
		(name, limit) => {
			expect(
				readJson(`{"${name}":${nestedArrays(limit)}}`, envelopeLimit)
					.ok,
			).toBe(true);
			expect(
				readJson(
					`{"${name}":${nestedArrays(limit + 1)}}`,
					envelopeLimit,
				),
			).toEqual({
				ok: false,
				error: { kind: "too_deep", scope: { kind: "member", name } },
			});
		},
	);
	it("counts a non-object envelope root using the document default", () => {
		expect(readJson("false", envelopeLimit).ok).toBe(true);
		expect(readJson(nestedArrays(38), envelopeLimit).ok).toBe(true);
		expect(readJson(nestedArrays(39), envelopeLimit)).toEqual({
			ok: false,
			error: { kind: "too_deep", scope: { kind: "document" } },
		});
	});
	it("looks up the decoded envelope name with separate limits for siblings", () => {
		const graph = nestedArrays(38);
		const layout = nestedArrays(33);
		const source = String.raw`{"graph":${graph},"l\u0061yout":${layout}}`;
		expect(readJson(source, envelopeLimit)).toEqual({
			ok: false,
			error: {
				kind: "too_deep",
				scope: { kind: "member", name: "layout" },
			},
		});
	});
	it("accepts the empty envelope even with a zero default limit", () => {
		const zero = { ...envelopeLimit, defaultMaxDepth: 0 };
		expect(readJson("{}", zero).ok).toBe(true);
		expect(readJson('{"extra":0}', zero).ok).toBe(true);
		expect(readJson('{"extra":[]}', zero)).toMatchObject({
			ok: false,
			error: {
				kind: "too_deep",
				scope: { kind: "member", name: "extra" },
			},
		});
	});
	it("checks depth at the opening token and only where a value is legal", () => {
		expect(
			readJson("[".repeat(33) + "invalid", documentLimit),
		).toMatchObject({ ok: false, error: { kind: "too_deep" } });
		expect(readJson("[".repeat(32) + "0[", documentLimit)).toMatchObject({
			ok: false,
			error: { kind: "malformed" },
		});
	});
	it("returns whichever of depth and duplicate violations comes first", () => {
		const deep = nestedArrays(32);
		expect(readJson(`{"a":0,"a":${deep}}`, documentLimit)).toMatchObject({
			ok: false,
			error: { kind: "duplicate_member" },
		});
		expect(readJson(`{"a":${deep},"a":0}`, documentLimit)).toMatchObject({
			ok: false,
			error: { kind: "too_deep" },
		});
	});
	it("leaves the byte limit to the transport", () => {
		const bytes = new TextEncoder().encode(" ".repeat(524_288) + "null");
		expect(readJsonBytes(bytes, documentLimit).ok).toBe(true);
	});
	it("handles 200,000 nested arrays without recursive calls", () => {
		const depth = 200_000;
		const source = nestedArrays(depth);
		expect(
			readJson(source, { mode: "document", maxDepth: 38 }),
		).toMatchObject({ ok: false, error: { kind: "too_deep" } });
		let node: JsonNode | undefined = treeOf(
			readJson(source, { mode: "document", maxDepth: depth + 1 }),
		);
		let count = 0;
		while (node?.kind === "array") {
			count++;
			node = node.items[0];
		}
		expect(count).toBe(depth);
		expect(node).toEqual({
			kind: "number",
			text: "0",
			value: 0,
			start: depth,
			end: depth + 1,
		});
	});
});

describe("duplicate members", () => {
	it.each([
		['{"n":9007199254740992,"n":0}', "/n"],
		['{"a":1,"a":2}', "/a"],
		[String.raw`{"a":1,"\u0061":2}`, "/a"],
		[String.raw`{"😀":1,"\uD83D\uDE00":2}`, "/😀"],
		['{"\udfff":1,"\\uDFFF":2}', "/\udfff"],
		[
			'{"nodes":[{}, {"config":{"mapping":{"k":{"value":1,"value":2}}}}]}',
			"/nodes/1/config/mapping/k/value",
		],
		['{"~a/b":{"":0,"":1}}', "/~0a~1b/"],
		['{"a":0,"a"invalid}', "/a"],
	])("reports the duplicate pointer in %s", (source, pointer) => {
		expect(readJson(source, documentLimit)).toEqual({
			ok: false,
			error: {
				kind: "duplicate_member",
				scope: { kind: "document" },
				pointer,
			},
		});
	});
	it("allows the same member name in different objects", () => {
		expect(readJson('{"a":{"n":1},"b":{"n":2}}', documentLimit).ok).toBe(
			true,
		);
	});
	it.each([
		'{"graph":{},"graph":{}}',
		String.raw`{"graph":{},"gr\u0061ph":{}}`,
	])("reports a top-level duplicate in the document scope", (source) => {
		expect(readJson(source, envelopeLimit)).toEqual({
			ok: false,
			error: {
				kind: "duplicate_member",
				scope: { kind: "document" },
				pointer: "/graph",
			},
		});
	});
	it("reports a relative pointer inside an envelope member", () => {
		expect(
			readJson(String.raw`{"gr\u0061ph":{"a":1,"a":2}}`, envelopeLimit),
		).toEqual({
			ok: false,
			error: {
				kind: "duplicate_member",
				scope: { kind: "member", name: "graph" },
				pointer: "/a",
			},
		});
	});
	it("reports a document pointer when the envelope root is an array", () => {
		expect(readJson('[{"a":1,"a":2}]', envelopeLimit)).toEqual({
			ok: false,
			error: {
				kind: "duplicate_member",
				scope: { kind: "document" },
				pointer: "/0/a",
			},
		});
	});
});

describe("byte input and error content", () => {
	it("throws for invalid depth options before decoding bytes", () => {
		expect(() =>
			readJsonBytes(Uint8Array.of(0xff), {
				...documentLimit,
				maxDepth: NaN,
			}),
		).toThrow(RangeError);
	});
	it("decodes valid UTF-8 and preserves the BOM for rejection", () => {
		const source = ' "😀" ';
		const encoder = new TextEncoder();
		expect(
			readJsonBytes(encoder.encode(source), documentLimit),
		).toStrictEqual(readJson(source, documentLimit));
		expect(
			readJsonBytes(encoder.encode(`\ufeff${source}`), documentLimit),
		).toMatchObject({ ok: false, error: { kind: "malformed" } });
	});
	it.each(['{"a":1,"a":2}', "[".repeat(33)])(
		"checks all UTF-8 bytes before reading JSON",
		(source) => {
			const prefix = new TextEncoder().encode(source);
			const invalid = new Uint8Array(prefix.length + 1);
			invalid.set(prefix);
			invalid[prefix.length] = 0xff;
			expect(readJsonBytes(invalid, documentLimit)).toEqual({
				ok: false,
				error: { kind: "malformed" },
			});
		},
	);
	it("returns only the error metadata and emits no logs", () => {
		const marker = "fixture-private-value";
		const log = vi.spyOn(console, "log");
		const error = vi.spyOn(console, "error");
		const warn = vi.spyOn(console, "warn");
		try {
			for (const source of [
				`["${marker}",]`,
				`{"a":"${marker}","a":1}`,
				`${"[".repeat(33)}"${marker}"`,
			]) {
				const result = readJson(source, documentLimit);
				expect(result.ok).toBe(false);
				expect(JSON.stringify(result)).not.toContain(marker);
			}
			expect(log).not.toHaveBeenCalled();
			expect(error).not.toHaveBeenCalled();
			expect(warn).not.toHaveBeenCalled();
		} finally {
			log.mockRestore();
			error.mockRestore();
			warn.mockRestore();
		}
	});
});
