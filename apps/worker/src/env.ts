import { z } from "zod";

// Variáveis de ambiente do worker. Uma inválida derruba a partida. O DATABASE_URL
// ainda não entra: o worker não usa o banco na 1.5b (a fila chega na 2.4b).
const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
	LOG_LEVEL: z
		.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
		.default("info"),
});

export type WorkerEnv = z.infer<typeof envSchema>;

// A mensagem cita só o NOME das variáveis; o valor pode ser um segredo.
export class EnvError extends Error {
	constructor(readonly variables: readonly string[]) {
		super(`Invalid environment variable(s): ${variables.join(", ")}`);
		this.name = "EnvError";
	}
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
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
