import {
	fork,
	spawn,
	type ChildProcess,
	type ChildProcessByStdio,
} from "node:child_process";
import { existsSync } from "node:fs";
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

// PORT=0 pede uma porta livre ao sistema; o log de prontidão informa a porta efetiva.
function readyPort(output: string): number {
	const line = output
		.split(String.fromCharCode(10))
		.find((l) => l.includes("api ready"));
	const port = (JSON.parse(line ?? "{}") as { port?: unknown }).port;
	if (typeof port !== "number") {
		throw new Error(`no port in the ready log:
${output}`);
	}
	return port;
}

interface Running {
	child: ChildProcess;
	output: () => string;
	// Preenchidos pelos eventos "error" e "close", ouvidos desde o spawn.
	state: { error?: Error; closed: boolean; code: number | null };
}

// "close" (e não "exit") só dispara depois que stdout e stderr terminam de ser
// lidos: a saída conferida pelo teste está completa.
function track(child: ChildProcess, streams: Readable[]): Running {
	children.push(child);
	let text = "";
	const state: Running["state"] = { closed: false, code: null };
	child.on("error", (error) => {
		state.error = error;
	});
	child.on("close", (code) => {
		state.closed = true;
		state.code = code;
	});
	for (const stream of streams) {
		stream.setEncoding("utf8");
		stream.on("data", (chunk: string) => {
			text += chunk;
		});
	}
	return { child, output: () => text, state };
}

async function waitFor(
	running: Running,
	text: string,
	timeoutMs: number,
): Promise<void> {
	const start = Date.now();
	while (!running.output().includes(text)) {
		if (running.state.error) {
			throw running.state.error;
		}
		if (running.state.closed) {
			throw new Error(`process exited early:
${running.output()}`);
		}
		if (Date.now() - start > timeoutMs) {
			throw new Error(`timeout waiting for "${text}":
${running.output()}`);
		}
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

// Espera o evento "close": o código de saída e a saída completa só valem depois dele.
async function waitForExit(running: Running): Promise<number | null> {
	const start = Date.now();
	while (!running.state.closed) {
		if (running.state.error) {
			throw running.state.error;
		}
		if (Date.now() - start > EXIT_TIMEOUT_MS) {
			throw new Error(`process did not exit:
${running.output()}`);
		}
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	return running.state.code;
}

describe("api process", { timeout: 40_000 }, () => {
	// No Linux (CI) o sinal é real. No Windows, process.kill(pid, "SIGTERM") mata o
	// processo à força, sem chamar o tratador: lá vale o teste por IPC abaixo.
	it.runIf(process.platform !== "win32")(
		"serves /health and exits 0 with a real SIGTERM",
		async () => {
			const child: ChildProcessByStdio<null, Readable, Readable> = spawn(
				process.execPath,
				[mainPath],
				{
					env: cleanEnv({ PORT: "0" }),
					stdio: ["ignore", "pipe", "pipe"],
				},
			);
			const running = track(child, [child.stdout, child.stderr]);
			await waitFor(running, "api ready", READY_TIMEOUT_MS);
			const port = readyPort(running.output());

			const response = await fetch(`http://127.0.0.1:${port}/health`);
			expect(response.status).toBe(200);

			child.kill("SIGTERM");
			expect(await waitForExit(running)).toBe(0);
			expect(running.output()).toContain("shutdown complete");
		},
	);

	// Mesmo shutdown(), acionado por uma mensagem IPC. Roda em qualquer sistema.
	it("serves /health and exits 0 on an IPC shutdown message", async () => {
		const child = fork(mainPath, [], {
			env: cleanEnv({ PORT: "0", FLOWOPS_TEST_IPC_SHUTDOWN: "1" }),
			// Sem os argumentos do worker do Vitest, que não valem para o processo filho.
			execArgv: [],
			silent: true,
		});
		const running = track(child, [
			child.stdout as Readable,
			child.stderr as Readable,
		]);
		await waitFor(running, "api ready", READY_TIMEOUT_MS);
		const port = readyPort(running.output());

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

	// Sem o opt-in FLOWOPS_TEST_IPC_SHUTDOWN=1, uma mensagem IPC não encerra o processo.
	it("ignores an IPC shutdown message without the test opt-in", async () => {
		const child = fork(mainPath, [], {
			env: cleanEnv({ PORT: "0" }),
			execArgv: [],
			silent: true,
		});
		const running = track(child, [
			child.stdout as Readable,
			child.stderr as Readable,
		]);
		await waitFor(running, "api ready", READY_TIMEOUT_MS);

		child.send("shutdown");
		await new Promise((resolve) => setTimeout(resolve, 1_500));
		expect(running.state.closed).toBe(false);
		expect(running.output()).not.toContain("shutdown started");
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
