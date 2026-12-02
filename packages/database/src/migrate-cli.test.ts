// Testa a fronteira do db:migrate: o que o processo escreve quando o driver falha.
import { createServer, type AddressInfo, type Server } from "node:net";
import { Client } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";

// Texto fictício que faz o papel de um dado sensível vindo do servidor.
const marker = "fictitious-marker";

const servers: Server[] = [];
// Quantas conexões os servidores de teste receberam.
let connections = 0;

// Servidor mínimo: fala só o bastante do protocolo do PostgreSQL para o driver
// receber um erro com o código e o texto escolhidos. Não precisa de Docker.
async function failingServer(code: string): Promise<string> {
	const fields = Buffer.from(`SFATAL\0C${code}\0M${marker}\0\0`);
	const header = Buffer.alloc(5);
	header.write("E");
	// O tamanho declarado inclui os 4 bytes dele mesmo.
	header.writeInt32BE(fields.length + 4, 1);
	const server = createServer((socket) => {
		connections++;
		socket.once("data", () => socket.end(Buffer.concat([header, fields])));
	});
	servers.push(server);
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", resolve),
	);
	const { port } = server.address() as AddressInfo;
	return `postgres://flowops:${marker}@127.0.0.1:${port}/flowops`;
}

// Executa o módulo real do CLI e junta tudo o que iria para o stderr.
async function runCli(url: string) {
	const written: string[] = [];
	vi.spyOn(console, "error").mockImplementation((...values) => {
		written.push(values.map(String).join(" "));
	});
	vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
		written.push(String(chunk));
		return true;
	});
	vi.stubEnv("DATABASE_URL", url);
	const previous = process.exitCode;
	try {
		// O CLI roda ao ser importado; limpar o cache faz rodar de novo.
		vi.resetModules();
		await import("./migrate-cli.js");
		return { stderr: written.join("\n"), exitCode: process.exitCode };
	} finally {
		// Sem restaurar, o código de erro do CLI reprovaria a execução dos testes.
		process.exitCode = previous;
	}
}

describe("db:migrate output", () => {
	afterEach(async () => {
		connections = 0;
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		await Promise.all(
			servers
				.splice(0)
				.map((server) => new Promise((done) => server.close(done))),
		);
	});

	it("receives the server text inside the driver error", async () => {
		// Controle: sem isto, os testes abaixo passariam mesmo sem o texto existir.
		const client = new Client({
			connectionString: await failingServer("28P01"),
		});

		await expect(client.connect()).rejects.toThrow(marker);
	});

	it("prints the stage and the code, never the driver text", async () => {
		const result = await runCli(await failingServer("28P01"));

		expect(result).toEqual({
			stderr: "Falha ao aplicar as migrations (etapa: conexão, código: 28P01)",
			exitCode: 1,
		});
	});

	it.each([
		marker,
		// Formato de errno: arbitrário e um que existe na lista de erros de rede.
		"EFICTITIOUS",
		"ECONNREFUSED",
	])("hides a server code that is not an SQLSTATE (%s)", async (code) => {
		const result = await runCli(await failingServer(code));

		expect(result).toEqual({
			stderr: "Falha ao aplicar as migrations (etapa: conexão, código: desconhecido)",
			exitCode: 1,
		});
	});

	it("prints a local network code from the list", async () => {
		// Nada escuta na porta 1: o erro nasce na máquina, não no servidor.
		const result = await runCli(
			`postgres://flowops:${marker}@127.0.0.1:1/flowops`,
		);

		expect(result).toEqual({
			stderr: "Falha ao aplicar as migrations (etapa: conexão, código: ECONNREFUSED)",
			exitCode: 1,
		});
	});

	// FLOW-14-B01: com PGPORT ou PGOPTIONS no ambiente, o driver mudaria a
	// conexão. O CLI recusa antes de abrir qualquer conexão.
	it.each(["PGPORT", "PGOPTIONS"])(
		"refuses %s in the environment without connecting",
		async (name) => {
			const url = await failingServer("28P01");
			vi.stubEnv(name, marker);

			const result = await runCli(url);

			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain(
				`(etapa: configuração): variáveis de ambiente do driver definidas (${name})`,
			);
			expect(result.stderr).not.toContain(marker);
			expect(connections).toBe(0);
		},
	);

	it("connects when no PG variable is set", async () => {
		const result = await runCli(await failingServer("28P01"));

		expect(result.stderr).toContain("etapa: conexão, código: 28P01");
		expect(connections).toBe(1);
	});

	it("keeps the messages written by the project", async () => {
		const result = await runCli(
			`postgres://127.0.0.1/flowops?host=${marker}`,
		);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain(
			"(etapa: configuração): DATABASE_URL inválida",
		);
		expect(result.stderr).not.toContain(marker);
	});
});
