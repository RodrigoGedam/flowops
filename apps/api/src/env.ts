import { z } from "zod";

// Variáveis de ambiente da API. Cada valor inválido derruba a partida em vez de
// virar um padrão silencioso. O DATABASE_URL ainda não entra: a API não usa o
// banco na 1.5b.
const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
	// Só a máquina local por padrão: expor a API na rede é uma escolha explícita
	// (HOST=0.0.0.0), não um acidente de quem rodou o projeto pela primeira vez.
	HOST: z
		.string()
		.regex(/^[A-Za-z0-9._:[\]-]+$/)
		.default("127.0.0.1"),
	PORT: z
		.string()
		.regex(/^[0-9]{1,5}$/)
		.transform(Number)
		.pipe(z.number().int().min(1).max(65535))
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
