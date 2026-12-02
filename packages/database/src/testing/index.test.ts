import { afterEach, describe, expect, it, vi } from "vitest";

// Contêiner de mentira: estes testes provam a ordem das ações do helper e não
// precisam do Docker.
const container = vi.hoisted(() => ({
	start: vi.fn(),
	stop: vi.fn(),
}));

vi.mock("./loopback-postgres-container.js", () => ({
	LOOPBACK_HOST: "127.0.0.1",
	LoopbackPostgreSqlContainer: class {
		withPassword() {
			return this;
		}
		start() {
			return container.start() as Promise<unknown>;
		}
	},
}));

const { startTestDatabase } = await import("./index.js");

describe("startTestDatabase", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.clearAllMocks();
	});

	// FLOW-15A-05: a recusa vem antes de subir o contêiner.
	it("refuses PG variables before starting any container", async () => {
		vi.stubEnv("PGOPTIONS", "fictitious-marker");

		await expect(startTestDatabase()).rejects.toThrow("PGOPTIONS");
		expect(container.start).not.toHaveBeenCalled();
	});

	// FLOW-15A-05: se criar o pool falha, o contêiner já subido é removido.
	it("stops the container when the pool cannot be created", async () => {
		container.start.mockResolvedValue({
			// sslmode inválido: a URL é recusada ao criar o pool.
			getConnectionUri: () =>
				"postgres://test:fictitious-marker@127.0.0.1:1/test?sslmode=bogus",
			stop: container.stop,
			getId: () => "fictitious-id",
		});

		const outcome = await startTestDatabase().then(
			() => "started",
			(error: unknown) => String(error),
		);

		expect(outcome).toContain("sslmode");
		expect(container.stop).toHaveBeenCalledTimes(1);
	});
});
