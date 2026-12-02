import { fork, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Readable } from "node:stream";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

// Testes de processo: sobem o JavaScript COMPILADO (dist/main.js), como o
// `pnpm dev:worker` faz. Por isso dependem de `pnpm build` (ou `pnpm typecheck`).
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

// O ambiente do teste não herda NODE_ENV nem LOG_LEVEL do terminal.
function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
	const env = { ...process.env };
	for (const name of ["NODE_ENV", "LOG_LEVEL"]) {
		delete env[name];
	}
	return { ...env, ...extra };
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

// Sem canal IPC: stdout e stderr por pipes. É como o worker roda num terminal.
function startPlain(env: Record<string, string> = {}): Running {
	const child = spawn(process.execPath, [mainPath], {
		env: cleanEnv(env),
		stdio: ["ignore", "pipe", "pipe"],
	});
	return track(child, [child.stdout, child.stderr]);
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

describe("worker process", { timeout: 40_000 }, () => {
	// Sem canal IPC, o processo precisa ficar vivo sozinho: é o temporizador do laço
	// ocioso que o segura. Sem ele, o Node sairia logo depois do log de prontidão.
	it("stays alive without an IPC channel after the ready log", async () => {
		const running = startPlain();
		await waitFor(running, "worker ready", READY_TIMEOUT_MS);

		await new Promise((resolve) => setTimeout(resolve, 3_000));
		expect(running.child.exitCode).toBeNull();
		expect(running.child.signalCode).toBeNull();
	});

	// No Linux (CI) o sinal é real. No Windows, process.kill(pid, "SIGTERM") mata o
	// processo à força, sem chamar o tratador: lá vale o teste por IPC abaixo.
	it.runIf(process.platform !== "win32")(
		"exits 0 with a real SIGTERM",
		async () => {
			const running = startPlain();
			await waitFor(running, "worker ready", READY_TIMEOUT_MS);

			running.child.kill("SIGTERM");
			expect(await waitForExit(running)).toBe(0);
			expect(running.output()).toContain("shutdown complete");
		},
	);

	// Mesmo shutdown(), acionado por uma mensagem IPC. Roda em qualquer sistema.
	it("exits 0 on an IPC shutdown message", async () => {
		const child = fork(mainPath, [], {
			env: cleanEnv({ FLOWOPS_TEST_IPC_SHUTDOWN: "1" }),
			// Sem os argumentos do worker do Vitest, que não valem para o processo filho.
			execArgv: [],
			silent: true,
		});
		const running = track(child, [
			child.stdout as Readable,
			child.stderr as Readable,
		]);
		await waitFor(running, "worker ready", READY_TIMEOUT_MS);

		child.send("shutdown");
		expect(await waitForExit(running)).toBe(0);
		const log = running.output();
		expect(log).toContain("shutdown started");
		expect(log).toContain("shutdown complete");
		expect(log).toContain('"service":"worker"');
	});

	// Sem o opt-in FLOWOPS_TEST_IPC_SHUTDOWN=1, uma mensagem IPC não encerra o processo.
	it("ignores an IPC shutdown message without the test opt-in", async () => {
		const child = fork(mainPath, [], {
			env: cleanEnv({}),
			execArgv: [],
			silent: true,
		});
		const running = track(child, [
			child.stdout as Readable,
			child.stderr as Readable,
		]);
		await waitFor(running, "worker ready", READY_TIMEOUT_MS);

		child.send("shutdown");
		await new Promise((resolve) => setTimeout(resolve, 1_500));
		expect(running.state.closed).toBe(false);
		expect(running.output()).not.toContain("shutdown started");
	});

	it("exits with a non-zero code on an invalid variable, without printing its value", async () => {
		const running = startPlain({ LOG_LEVEL: "SECRET-VALUE-999" });

		const code = await waitForExit(running);
		expect(code).not.toBe(0);
		expect(running.output()).toContain("LOG_LEVEL");
		expect(running.output()).not.toContain("SECRET-VALUE-999");
	});
});
