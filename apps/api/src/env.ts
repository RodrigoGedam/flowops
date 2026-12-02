import { isIP } from "node:net";
import { z } from "zod";

// Aceita um IP (v4 ou v6, sem colchetes) ou um nome de host com rótulos de 1 a 63
// caracteres (letras, dígitos e hífen no meio), como na RFC 1123.
const HOST_LABEL = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

function isValidHost(value: string): boolean {
	if (isIP(value) !== 0) {
		return true;
	}
	return (
		value.length > 0 &&
		value.length <= 253 &&
		value.split(".").every((label) => HOST_LABEL.test(label))
	);
}

// Variáveis de ambiente da API. Cada valor inválido derruba a partida em vez de
// virar um padrão silencioso. O DATABASE_URL ainda não entra: a API não usa o
// banco na 1.5b.
const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
	// Só a máquina local por padrão: expor a API na rede é uma escolha explícita
	// (HOST=0.0.0.0), não um acidente de quem rodou o projeto pela primeira vez.
	HOST: z.string().refine(isValidHost).default("127.0.0.1"),
	PORT: z
		.string()
		.regex(/^[0-9]{1,5}$/)
		.transform(Number)
		// 0 pede uma porta livre ao sistema; os testes de processo usam isso.
		.pipe(z.number().int().min(0).max(65535))
		.default(3000),
	LOG_LEVEL: z
		.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
		.default("info"),
});

export type ApiEnv = z.infer<typeof envSchema>;

// Erro de configuração: a mensagem cita só o NOME das variáveis. O valor pode ser
// um segredo digitado no lugar errado, então nunca é impresso.
export class EnvError extends Error {
	constructor(readonly variables: readonly string[]) {
		super(`Invalid environment variable(s): ${variables.join(", ")}`);
		this.name = "EnvError";
	}
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
	const result = envSchema.safeParse(source);
	if (result.success) {
		return result.data;
	}
	const names = new Set(
		result.error.issues.map((issue) =>
			String(issue.path[0] ?? "(unknown)"),
		),
	);
	throw new EnvError([...names]);
}
