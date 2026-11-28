import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { parseDatabaseUrl } from "./database-url.js";

// Senha fictícia, usada para provar que as mensagens não repetem o valor.
const marker = "fictitious-marker";

// O parser do próprio driver, carregado a partir do pg: é dependência dele, não do
// projeto, e só os testes o usam para conferir o destino efetivo da conexão.
const fromHere = createRequire(import.meta.url);
const parseAsDriver = createRequire(fromHere.resolve("pg"))(
	"pg-connection-string",
) as (
	url: string,
) => Record<"host" | "port" | "user" | "password" | "database", string | null>;

const onlyAllowed = "só os parâmetros sslmode e application_name";
const badHost = "o host não pode começar com / nem conter %";
const outerBlank = "há espaço em branco no início ou no fim";
const local = `postgres://flowops:${marker}@127.0.0.1:5432/flowops`;

describe("parseDatabaseUrl", () => {
	it.each([
		local,
		"postgresql://localhost/flowops",
		`postgres://flowops:${marker}@127.0.0.1/flowops`,
		`${local}?sslmode=disable`,
		`${local}?application_name=flowops-migrate`,
		`${local}?sslmode=require&application_name=flowops%20migrate`,
	])("accepts a valid URL and returns it unchanged (%#)", (url) => {
		expect(parseDatabaseUrl(url)).toBe(url);
	});

	it.each([
		[
			`postgres://flowops:p%40ss@db.example.test:6543/flowops?sslmode=disable&application_name=x%20y`,
			{
				host: "db.example.test",
				port: "6543",
				user: "flowops",
				password: "p@ss",
				database: "flowops",
			},
		],
		[
			`postgres://reader@127.0.0.1/other?application_name=x`,
			{
				host: "127.0.0.1",
				port: "",
				user: "reader",
				password: "",
				database: "other",
			},
		],
	])(
		"gives the driver the destination written in the authority (%#)",
		(url, expected) => {
			const { host, port, user, password, database } = parseAsDriver(
				parseDatabaseUrl(url),
			);

			expect({ host, port, user, password, database }).toEqual(expected);
		},
	);

	it("rejects overrides that the driver would obey", () => {
		// Controle: sem a recusa, o driver usaria os valores da query.
		const url = `${local}?port=9999&user=other&password=other`;

		expect(parseAsDriver(url)).toMatchObject({
			port: "9999",
			user: "other",
			password: "other",
		});
		expect(() => parseDatabaseUrl(url)).toThrow(onlyAllowed);
	});

	it.each([
		["a missing value", undefined, "não definida"],
		["an empty value", "", "não definida"],
		["a leading space", ` ${local}`, outerBlank],
		["a trailing space", `${local} `, outerBlank],
		["a trailing newline", `${local}\n`, outerBlank],
		["a leading control character", `\u0001${local}`, outerBlank],
		["a leading non-breaking space", ` ${local}`, outerBlank],
		["text that is not a URL", marker, "não é uma URL"],
		[
			"another scheme",
			`mysql://flowops:${marker}@127.0.0.1/flowops`,
			"esquema",
		],
		["a port in the query string", `${local}?port=${marker}`, onlyAllowed],
		["a user in the query string", `${local}?user=${marker}`, onlyAllowed],
		[
			"a password in the query string",
			`${local}?password=${marker}`,
			onlyAllowed,
		],
		["a host in the query string", `${local}?host=${marker}`, onlyAllowed],
		[
			"a hostaddr in the query string",
			`${local}?sslmode=disable&hostaddr=${marker}`,
			onlyAllowed,
		],
		[
			"an encoded host key in the query string",
			`${local}?%68ost=${marker}`,
			onlyAllowed,
		],
		[
			"an unknown parameter",
			`${local}?connect_timeout=${marker}`,
			onlyAllowed,
		],
		[
			"an allowed name in another case",
			`${local}?SSLMODE=${marker}`,
			onlyAllowed,
		],
		["a socket path as host", `postgres://%2Fvar%2Frun/${marker}`, badHost],
		[
			"a host that decodes to a percent sign",
			`postgres://%2541/${marker}`,
			badHost,
		],
		[
			"an encoded host that the driver reads literally",
			`postgres://%6Aocalhost/${marker}?application_name=a b`,
			badHost,
		],
		[
			"a badly encoded host",
			`postgres://%E0%A4/${marker}`,
			"o host está mal codificado",
		],
		["a URL without host", `postgres:///${marker}`, "falta o host"],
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
