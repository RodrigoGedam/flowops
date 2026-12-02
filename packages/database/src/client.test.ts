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
	it.each(["PGPORT", "PGOPTIONS", "PGPASSWORD"])(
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
