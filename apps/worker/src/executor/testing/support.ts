import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Apoio dos testes do executor. Nenhum código de produção importa esta pasta.
//
// Toda thread roda do JavaScript compilado: o Node não resolve os imports `.js` para
// os arquivos `.ts` de `src/`. Por isso os testes dependem de `pnpm build` (ou de
// `pnpm typecheck`), como o main.process.test.ts.
const distExecutor = new URL("../../../dist/executor/", import.meta.url);

export function distUrl(relativePath: string): URL {
	return new URL(relativePath, distExecutor);
}

// Falha com uma mensagem clara quando o dist/ não existe ou está incompleto.
export function requireDist(...relativePaths: string[]): void {
	for (const relativePath of relativePaths) {
		const path = fileURLToPath(distUrl(relativePath));
		if (!existsSync(path))
			throw new Error(
				`${path} not found. Run \`pnpm build\` before \`pnpm test\`.`,
			);
	}
}

// Toda espera dos testes tem prazo: um defeito que deixaria a promessa pendente
// reprova o teste com uma mensagem, em vez de travá-lo até o limite do Vitest.
export async function withDeadline<T>(
	promise: Promise<T>,
	ms: number,
	label: string,
): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const expired = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`timed out after ${ms} ms: ${label}`)),
			ms,
		);
	});
	try {
		return await Promise.race([promise, expired]);
	} finally {
		clearTimeout(timer);
	}
}
