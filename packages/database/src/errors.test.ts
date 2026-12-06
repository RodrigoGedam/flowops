import { DatabaseError } from "pg";
import { describe, expect, it } from "vitest";
import { safeErrorCode } from "./errors.js";

function local(code: unknown): Error {
	return Object.assign(new Error("fictitious-marker"), { code });
}

function fromServer(code: string): DatabaseError {
	return Object.assign(new DatabaseError("fictitious-marker", 0, "error"), {
		code,
	});
}

describe("safeErrorCode", () => {
	it.each([
		"ECONNREFUSED",
		"ENOTFOUND",
		"ETIMEDOUT",
		"ECONNRESET",
		"EHOSTUNREACH",
		"EACCES",
	])("keeps the local network code %s", (code) => {
		expect(safeErrorCode(local(code))).toBe(code);
	});

	it.each([
		"23502",
		"23505",
		"42P01",
		"57P01",
		"08006",
		"28P01",
		"3D000",
		"IM001",
	])("keeps the known SQLSTATE %s", (code) => {
		expect(safeErrorCode(fromServer(code))).toBe(code);
	});

	it("keeps an SQLSTATE sent by the server, also when wrapped", () => {
		const wrapped = new Error("wrapper", { cause: fromServer("42P01") });

		expect(safeErrorCode(wrapped)).toBe("42P01");
	});

	it.each([
		["another local errno", local("EPIPE")],
		["a local code shaped like an SQLSTATE", local("28P01")],
		["arbitrary local text", local("fictitious-marker")],
		["a code that is not text", local(42)],
		// FLOW-14-B04: formato de SQLSTATE válido, mas fora da lista conhecida.
		["an SQLSTATE-shaped code that is not known", fromServer("ZZZZZ")],
		["an SQLSTATE-shaped numeric code", fromServer("99999")],
		["a server code shaped like an errno", fromServer("EFICTITIOUS")],
		["a server code from the network list", fromServer("ECONNREFUSED")],
		["arbitrary server text", fromServer("fictitious-marker")],
	])("hides %s", (_case, error) => {
		expect(safeErrorCode(error)).toBe("desconhecido");
	});

	it("returns nothing when there is no code", () => {
		expect(safeErrorCode(new Error("fictitious-marker"))).toBeUndefined();
		expect(safeErrorCode("fictitious-marker")).toBeUndefined();
	});
});
