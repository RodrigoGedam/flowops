import { describe, expect, it } from "vitest";
import { parseDatabaseUrl } from "./database-url.js";

// Senha fictícia, usada para provar que as mensagens não repetem o valor.
const marker = "fictitious-marker";

describe("parseDatabaseUrl", () => {
	it.each([
		`postgres://flowops:${marker}@127.0.0.1:5432/flowops`,
		"postgresql://localhost/flowops",
	])("accepts a complete PostgreSQL URL (%#)", (url) => {
		expect(parseDatabaseUrl(url)).toBe(url);
	});

	it("accepts a URL without port", () => {
		const url = `postgres://flowops:${marker}@127.0.0.1/flowops`;

		expect(parseDatabaseUrl(url)).toBe(url);
	});

	it.each([
		["a missing value", undefined, "não definida"],
		["an empty value", "", "não definida"],
		["text that is not a URL", marker, "não é uma URL"],
		[
			"another scheme",
			`mysql://flowops:${marker}@127.0.0.1/flowops`,
			"esquema",
		],
		["a URL without host", `postgres:///${marker}`, "falta o host"],
		[
			"a host in the query string",
			`postgres://127.0.0.1/flowops?host=${marker}`,
			"host e hostaddr não são aceitos",
		],
		[
			"a hostaddr in the query string",
			`postgres://127.0.0.1/flowops?sslmode=disable&hostaddr=${marker}`,
			"host e hostaddr não são aceitos",
		],
		[
			"an encoded host key in the query string",
			`postgres://127.0.0.1/flowops?%68ost=${marker}`,
			"host e hostaddr não são aceitos",
		],
		[
			"a URL without database",
			`postgres://flowops:${marker}@127.0.0.1:5432`,
			"falta o nome do banco",
		],
		[
			"an empty database name",
			`postgres://flowops:${marker}@127.0.0.1:5432/`,
			"falta o nome do banco",
		],
	])("rejects %s without echoing it", (_case, url, reason) => {
		let message = "";
		try {
			parseDatabaseUrl(url);
		} catch (error) {
			message = String(error);
		}

		expect(message).toContain(reason);
		expect(message).not.toContain(marker);
	});
});
