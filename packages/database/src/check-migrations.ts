// Revisão de migrations (pnpm db:check): reprova histórico inconsistente e schema
// alterado sem migration. Compara o que está no índice do Git, sem tocar no repositório.
import { execFileSync, spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = fileURLToPath(new URL("..", import.meta.url));
// Precisa apontar para o mesmo schema do drizzle.config.ts.
const schemaPath = join(packageDir, "src", "schema", "tables.ts").replaceAll(
	"\\",
	"/",
);
const drizzleKit = join(
	dirname(createRequire(import.meta.url).resolve("drizzle-kit")),
	"bin.cjs",
);

type Files = Map<string, Buffer>;

function git(args: string[]): Buffer {
	return execFileSync("git", args, { cwd: packageDir });
}

function readVersioned(): Files {
	const paths = git(["ls-files", "-z", "--", "migrations"])
		.toString("utf8")
		.split("\0")
		.filter(Boolean);
	if (paths.length === 0) {
		throw new Error("nenhuma migration no índice do Git.");
	}
	return new Map(
		paths.map((path) => [path, git(["cat-file", "blob", `:./${path}`])]),
	);
}

function readDirectory(root: string): Files {
	return new Map(
		readdirSync(join(root, "migrations"), {
			recursive: true,
			withFileTypes: true,
		})
			.filter((entry) => entry.isFile())
			.map((entry) => {
				const file = join(entry.parentPath, entry.name);
				const path = relative(root, file).replaceAll("\\", "/");
				return [path, readFileSync(file)];
			}),
	);
}

function runDrizzleKit(cwd: string, args: string[]) {
	const result = spawnSync(
		process.execPath,
		[drizzleKit, ...args, "--dialect=postgresql", "--out=migrations"],
		// Entrada vazia: uma pergunta interativa falha em vez de travar o CI.
		{ cwd, encoding: "utf8", input: "", timeout: 60_000 },
	);
	return {
		status: result.status,
		output: `${result.stdout}${result.stderr}`,
	};
}

// O drizzle-kit pode sair com 0 mesmo depois de um erro (schema inválido ou pergunta
// sem terminal). Por isso o sucesso exige também a mensagem esperada.
function assertSuccess(
	run: ReturnType<typeof runDrizzleKit>,
	command: string,
	message: string,
): void {
	if (run.status !== 0 || !run.output.includes(message)) {
		throw new Error(`drizzle-kit ${command} falhou:\n${run.output}`);
	}
}

function main(): void {
	const versioned = readVersioned();
	const workDir = mkdtempSync(join(tmpdir(), "flowops-db-check-"));
	try {
		for (const [path, content] of versioned) {
			const target = join(workDir, path);
			mkdirSync(dirname(target), { recursive: true });
			writeFileSync(target, content);
		}

		assertSuccess(
			runDrizzleKit(workDir, ["check"]),
			"check",
			"Everything's fine",
		);

		// Gerar numa cópia mantém o drift visível: a próxima execução falha de novo.
		const generate = runDrizzleKit(workDir, [
			"generate",
			`--schema=${schemaPath}`,
		]);
		const generated = readDirectory(workDir);
		const different = [
			...new Set([...versioned.keys(), ...generated.keys()]),
		].filter((path) => {
			const before = versioned.get(path);
			const after = generated.get(path);
			return !before || !after || !before.equals(after);
		});
		if (different.length > 0) {
			throw new Error(
				`o schema difere das migrations versionadas. Gere a migration e adicione-a ao índice. Diferenças: ${different.join(", ")}`,
			);
		}
		assertSuccess(generate, "generate", "No schema changes");
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
	console.log("Migrations conferem com o schema.");
}

try {
	main();
} catch (error) {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`db:check: ${message}`);
	process.exitCode = 1;
}
