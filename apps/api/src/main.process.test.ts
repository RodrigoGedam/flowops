import {
	fork,
	spawn,
	type ChildProcess,
	type ChildProcessByStdio,
} from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import type { Readable } from "node:stream";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

// Testes de processo: sobem o JavaScript COMPILADO (dist/main.js), como o
// `pnpm dev:api` faz. Por isso dependem de `pnpm build` (ou `pnpm typecheck`).
const mainPath = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const READY_TIMEOUT_MS = 20_000;
const EXIT_TIMEOUT_MS = 15_000;

const children: ChildProcess[] = [];

beforeAll(() => {
	if (!existsSync(mainPath)) {
		throw new Error(
			"dist/main.js not found. Run `pnpm build` before `pnpm test`.",
		);
	}
});

// Nenhum processo fica órfão, mesmo se um teste falhar no meio.
afterEach(() => {
	for (const child of children.splice(0)) {
		if (child.exitCode === null && child.signalCode === null) {
			child.kill("SIGKILL");
		}
	}
});

// O ambiente do teste não herda HOST, PORT, NODE_ENV nem LOG_LEVEL do terminal.
function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
	const env = { ...process.env };
	for (const name of ["HOST", "PORT", "NODE_ENV", "LOG_LEVEL"]) {
		delete env[name];
	}
	return { ...env, ...extra };
}

async function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port =
				typeof address === "object" && address ? address.port : 0;
			server.close(() => resolve(port));
		});
	});
}

interface Running {
	child: ChildProcess;
	output: () => string;
}

function track(child: ChildProcess, streams: Readable[]): Running {
	children.push(child);
	let text = "";
	for (const stream of streams) {
		stream.setEncoding("utf8");
		stream.on("data", (chunk: string) => {
			text += chunk;
		});
	}
	return { child, output: () => text };
}

async function waitFor(
	running: Running,
	text: string,
	timeoutMs: number,
): Promise<void> {
	const start = Date.now();
	while (!running.output().includes(text)) {
		if (running.child.exitCode !== null) {
			throw new Error(`process exited early:\n${running.output()}`);
		}
		if (Date.now() - start > timeoutMs) {
			throw new Error(
				`timeout waiting for "${text}":\n${running.output()}`,
			);
		}
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

async function waitForExit(running: Running): Promise<number | null> {
	const { child } = running;
	if (child.exitCode !== null) {
		return child.exitCode;
	}
	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() =>
				reject(new Error(`process did not exit:\n${running.output()}`)),
			EXIT_TIMEOUT_MS,
		);
		child.once("exit", (code) => {
			clearTimeout(timer);
			resolve(code);
		});
	});
}

describe("api process", { timeout: 40_000 }, () => {
	// No Linux (CI) o sinal é real. No Windows, process.kill(pid, "SIGTERM") mata o
	// processo à força, sem chamar o tratador: lá vale o teste por IPC abaixo.
	it.runIf(process.platform !== "win32")(
		"serves /health and exits 0 with a real SIGTERM",
		async () => {
			const port = await freePort();
			const child: ChildProcessByStdio<null, Readable, Readable> = spawn(
				process.execPath,
				[mainPath],
				{
					env: cleanEnv({ PORT: String(port) }),
					stdio: ["ignore", "pipe", "pipe"],
				},
			);
			const running = track(child, [child.stdout, child.stderr]);
			await waitFor(running, "api ready", READY_TIMEOUT_MS);

			const response = await fetch(`http://127.0.0.1:${port}/health`);
			expect(response.status).toBe(200);

			child.kill("SIGTERM");
			expect(await waitForExit(running)).toBe(0);
			expect(running.output()).toContain("shutdown complete");
		},
	);

	// Mesmo shutdown(), acionado por uma mensagem IPC. Roda em qualquer sistema.
	it("serves /health and exits 0 on an IPC shutdown message", async () => {
		const port = await freePort();
		const child = fork(mainPath, [], {
			env: cleanEnv({ PORT: String(port) }),
			// Sem os argumentos do worker do Vitest, que não valem para o processo filho.
			execArgv: [],
			silent: true,
		});
		const running = track(child, [
			child.stdout as Readable,
			child.stderr as Readable,
		]);
		await waitFor(running, "api ready", READY_TIMEOUT_MS);

		const response = await fetch(`http://127.0.0.1:${port}/health`);
		expect(response.status).toBe(200);
		const body = (await response.json()) as unknown;
		expect(body).toEqual({ status: "ok" });

		child.send("shutdown");
		expect(await waitForExit(running)).toBe(0);
		const log = running.output();
		expect(log).toContain("shutdown started");
		expect(log).toContain("shutdown complete");
		expect(log).toContain('"service":"api"');
	});

	it("exits with a non-zero code on an invalid variable, without printing its value", async () => {
		const child = spawn(process.execPath, [mainPath], {
			env: cleanEnv({ PORT: "SECRET-VALUE-999" }),
			stdio: ["ignore", "pipe", "pipe"],
		});
		const running = track(child, [child.stdout, child.stderr]);

		const code = await waitForExit(running);
		expect(code).not.toBe(0);
		expect(running.output()).toContain("PORT");
		expect(running.output()).not.toContain("SECRET-VALUE-999");
	});
});
