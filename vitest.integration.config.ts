import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["{packages,apps}/*/**/*.integration.test.ts"],
		// A primeira execução baixa a imagem do PostgreSQL; o limite padrão não basta.
		hookTimeout: 180_000,
	},
});
