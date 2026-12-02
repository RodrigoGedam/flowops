import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { parseDatabaseConfig, parseDatabaseUrl } from "./database-url.js";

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
const outerBlank =
	"há espaço em branco no início ou no fim. Remova o espaço acidental; para um espaço intencional, escreva %20.";
const badEscape = "todo % precisa formar um escape válido";
const encodedName = "os nomes dos parâmetros não podem ser codificados";
const noSpace = "há espaço ou caractere de controle no meio";
const badSsl = "sslmode deve ser disable, prefer, require ou verify-full";
const needsVerify = "use sslmode=verify-full";
const local = `postgres://flowops:${marker}@127.0.0.1:5432/flowops`;

describe("parseDatabaseUrl", () => {
	it.each([
		local,
		"postgresql://flowops@localhost/flowops",
		`postgres://flowops:${marker}@127.0.0.1/flowops`,
		`${local}?sslmode=disable`,
		`${local}?application_name=flowops-migrate`,
		`${local}?sslmode=require&application_name=flowops%20migrate`,
		`${local}?sslmode=prefer`,
		`postgres://flowops:${marker}@[::1]:5432/flowops`,
		`postgres://flowops:${marker}@db.example.test/flowops?sslmode=verify-full`,
		// Espaço escrito como %20, na senha e no parâmetro.
		`postgres://flowops:p%20w%2Fd@127.0.0.1/flowops?application_name=a%20b`,
	])("accepts a valid URL and returns it unchanged (%#)", (url) => {
		expect(parseDatabaseUrl(url)).toBe(url);
	});

	it.each([
		[
			`postgres://flowops:p%40ss@db.example.test:6543/flowops?sslmode=verify-full&application_name=x%20y`,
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
		// FLOW-15A-13: sem usuário o driver usaria o do sistema.
		[
			"a URL without user",
			`postgres://127.0.0.1/${marker}`,
			"falta o usuário",
		],
		// FLOW-15A-10: a porta 5432 vale só para a porta omitida.
		[
			"port 0",
			`postgres://flowops:${marker}@127.0.0.1:0/flowops`,
			"a porta deve estar entre 1 e 65535",
		],
		[
			"a port above 65535",
			`postgres://flowops:${marker}@127.0.0.1:65536/flowops`,
			"não é uma URL",
		],
		// FLOW-15A-11: o host entre colchetes que decodifica para um caminho.
		[
			"an encoded bracketed host that decodes to a path",
			`postgres://flowops:${marker}@%5B%2Fvar%2Frun%5D/flowops`,
			badHost,
		],
		// FLOW-15A-01: com "%" malformado o driver recodifica a URL e perde o sslmode.
		[
			"an encoded sslmode key with a malformed percent elsewhere",
			`postgres://flowops:${marker}@db.example.test/flowops?%73slmode=verify-full&application_name=100%!`,
			badEscape,
		],
		[
			"a malformed percent in the password",
			`postgres://flowops:p%zz${marker}@127.0.0.1/flowops`,
			badEscape,
		],
		[
			"an encoded sslmode key",
			`${local}?%73slmode=verify-full`,
			encodedName,
		],
		[
			"an encoded application_name key",
			`${local}?application%5Fname=x`,
			encodedName,
		],
		// FLOW-14-B03: o driver recodifica a URL com espaço e muda a senha.
		[
			"a literal space in the password",
			`postgres://flowops:a b%2F${marker}@127.0.0.1/flowops`,
			noSpace,
		],
		[
			"a literal space in the query",
			`${local}?application_name=a b`,
			noSpace,
		],
		[
			"a literal space in the path",
			`postgres://flowops:${marker}@127.0.0.1/flow ops`,
			noSpace,
		],
		[
			"a tab in the middle",
			`postgres://flowops:${marker}@127.0.0.1/flow\tops`,
			noSpace,
		],
		// FLOW-14-B02: sslmode só aceita quatro valores.
		["sslmode=no-verify", `${local}?sslmode=no-verify`, badSsl],
		["sslmode=verify-ca", `${local}?sslmode=verify-ca`, badSsl],
		["sslmode=allow", `${local}?sslmode=allow`, badSsl],
		["an empty sslmode", `${local}?sslmode=`, badSsl],
		["sslmode in another case", `${local}?sslmode=REQUIRE`, badSsl],
		[
			"a repeated sslmode",
			`${local}?sslmode=disable&sslmode=verify-full`,
			"sslmode aparece mais de uma vez",
		],
		[
			"a remote host without sslmode",
			`postgres://flowops:${marker}@db.example.test/flowops`,
			needsVerify,
		],
		[
			"a remote host with sslmode=require",
			`postgres://flowops:${marker}@db.example.test/flowops?sslmode=require`,
			needsVerify,
		],
		[
			"a remote host with sslmode=disable",
			`postgres://flowops:${marker}@10.0.0.5/flowops?sslmode=disable`,
			needsVerify,
		],
		[
			"a host that only starts like localhost",
			`postgres://flowops:${marker}@localhost.example.test/flowops?sslmode=prefer`,
			needsVerify,
		],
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
			`postgres://%6Aocalhost/${marker}?application_name=a%!`,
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

describe("parseDatabaseConfig", () => {
	it("builds the fields from a validated URL, without the URL text", () => {
		const config = parseDatabaseConfig(
			"postgres://flowops:p%40ss@db.example.test:6543/flowops?sslmode=verify-full&application_name=x%20y",
		);

		expect(config).toEqual({
			host: "db.example.test",
			port: 6543,
			user: "flowops",
			password: "p@ss",
			database: "flowops",
			application_name: "x y",
			ssl: { rejectUnauthorized: true, servername: "db.example.test" },
		});
		expect(config).not.toHaveProperty("connectionString");
	});

	it("defaults the port and keeps a local URL without sslmode in plain text", () => {
		const config = parseDatabaseConfig(local);

		expect(config).toMatchObject({
			host: "127.0.0.1",
			port: 5432,
			ssl: false,
		});
	});

	it("uses the bare IPv6 address and no SNI name for an IP", () => {
		const config = parseDatabaseConfig(
			`postgres://flowops:${marker}@[::1]:5432/flowops?sslmode=require`,
		);

		expect(config).toMatchObject({
			host: "::1",
			ssl: { rejectUnauthorized: true },
		});
		expect(config.ssl).not.toHaveProperty("servername");
	});

	it("verifies the certificate for prefer and require, and not for disable", () => {
		const modes = ["prefer", "require", "disable"].map(
			(mode) => parseDatabaseConfig(`${local}?sslmode=${mode}`).ssl,
		);

		expect(modes).toEqual([
			{ rejectUnauthorized: true },
			{ rejectUnauthorized: true },
			false,
		]);
	});

	it("blocks the pgpass lookup when the URL has no password", () => {
		const { password } = parseDatabaseConfig(
			"postgres://flowops@127.0.0.1/flowops",
		);

		expect(typeof password).toBe("function");
	});

	it("still validates, without echoing the value", () => {
		expect(() => parseDatabaseConfig(`${local}?sslmode=no-verify`)).toThrow(
			"sslmode deve ser",
		);
	});
});

describe("parseDatabaseConfig host and port", () => {
	it("refuses an encoded bracketed host before it can become a socket path", () => {
		expect(() =>
			parseDatabaseConfig(
				`postgres://flowops:${marker}@%5B%2Fvar%2Frun%5D/flowops`,
			),
		).toThrow(badHost);
	});

	it("takes the brackets off only a valid IPv6 literal", () => {
		const config = parseDatabaseConfig(
			`postgres://flowops@[::1]:6543/flowops`,
		);

		expect(config).toMatchObject({ host: "::1", port: 6543 });
	});

	it("uses 5432 only when the port is omitted", () => {
		expect(
			parseDatabaseConfig("postgres://flowops@127.0.0.1/flowops").port,
		).toBe(5432);
		expect(
			parseDatabaseConfig("postgres://flowops@127.0.0.1:/flowops").port,
		).toBe(5432);
		expect(
			parseDatabaseConfig("postgres://flowops@127.0.0.1:65535/flowops")
				.port,
		).toBe(65535);
	});
});
