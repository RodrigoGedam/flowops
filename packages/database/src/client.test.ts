import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseError } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	assertNoDriverEnvironment,
	createDatabase,
	DRIVER_ENVIRONMENT_VARIABLES,
} from "./client.js";

describe("createDatabase", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	// FLOW-14-B01: o pg completa o que falta com variáveis PG*; recusar é a saída.
	it.each([
		"PGPORT",
		"PGOPTIONS",
		"PGPASSWORD",
		"PGPASSFILE",
		"PGPASS_NO_DEESCAPE",
	])(
		"refuses to connect when %s is set, naming only the variable",
		(name) => {
			vi.stubEnv(name, "fictitious-marker");

			let message = "";
			try {
				createDatabase("postgres://flowops:x@127.0.0.1:1/flowops");
			} catch (error) {
				message = String(error);
			}

			expect(message).toContain(name);
			expect(message).not.toContain("fictitious-marker");
		},
	);

	// FLOW-15A-02: o certificado é verificado mesmo com a verificação desligada no
	// ambiente (NODE_TLS_REJECT_UNAUTHORIZED=0 pode vir do .env).
	it("hands the pool a verifying ssl config despite NODE_TLS_REJECT_UNAUTHORIZED=0", async () => {
		vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
		const database = createDatabase(
			"postgres://flowops:fictitious-marker@db.example.test/flowops?sslmode=verify-full",
		);

		expect(database.pool.options).toMatchObject({
			host: "db.example.test",
			ssl: { rejectUnauthorized: true, servername: "db.example.test" },
		});
		expect(database.pool.options).not.toHaveProperty("connectionString");
		await database.close();
	});

	// FLOW-15A-03: sem senha na URL, o driver consultaria o arquivo pgpass.
	it("does not read a pgpass file when the URL has no password", async () => {
		const home = mkdtempSync(join(tmpdir(), "flowops-pgpass-"));
		const received: string[] = [];
		const server = createServer((socket) => {
			let step = 0;
			socket.on("data", (data) => {
				step++;
				if (step === 1) {
					// AuthenticationCleartextPassword: o cliente responde com a senha.
					const request = Buffer.alloc(9);
					request.write("R");
					request.writeInt32BE(8, 1);
					request.writeInt32BE(3, 5);
					socket.write(request);
				} else {
					received.push(data.toString("latin1"));
					socket.destroy();
				}
			});
		});
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		const { port } = server.address() as AddressInfo;
		try {
			// pgpass: host:porta:banco:usuário:senha. No Unix o arquivo exige modo 0600;
			// no Windows o módulo lê %APPDATA%/postgresql/pgpass.conf.
			const line = `127.0.0.1:${String(port)}:*:*:leaked-marker\n`;
			writeFileSync(join(home, ".pgpass"), line, { mode: 0o600 });
			mkdirSync(join(home, "postgresql"));
			writeFileSync(join(home, "postgresql", "pgpass.conf"), line);
			vi.stubEnv("HOME", home);
			vi.stubEnv("APPDATA", home);
			const database = createDatabase(
				`postgres://flowops@127.0.0.1:${String(port)}/flowops`,
			);
			database.pool.on("error", () => {});

			await database.pool.query("select 1").catch(() => undefined);
			await database.close();

			expect(received.join("")).not.toContain("leaked-marker");
		} finally {
			await new Promise((done) => server.close(done));
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("refuses every variable on the list and nothing else", () => {
		for (const name of DRIVER_ENVIRONMENT_VARIABLES) {
			expect(() => assertNoDriverEnvironment({ [name]: "x" })).toThrow(
				name,
			);
		}
		expect(() => assertNoDriverEnvironment({ HOME: "x" })).not.toThrow();
	});

	it("reports an idle connection error with its code only", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		// O pool só conecta na primeira consulta: nenhum banco é necessário aqui.
		const database = createDatabase(
			"postgres://flowops:fictitious-marker@127.0.0.1:1/flowops",
		);
		// Do mesmo tipo que o driver usa para um erro enviado pelo servidor.
		const error = Object.assign(
			new DatabaseError("fictitious-marker payload", 0, "error"),
			{ code: "57P01", client: { password: "fictitious-marker" } },
		);

		expect(() => database.pool.emit("error", error)).not.toThrow();
		expect(log.mock.calls).toEqual([
			["database: erro de conexão (código: 57P01)"],
		]);
		await database.close();
	});
});
