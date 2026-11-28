import { DatabaseError } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDatabase } from "./client.js";

describe("createDatabase", () => {
	afterEach(() => {
		vi.restoreAllMocks();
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
