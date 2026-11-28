import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["{packages,apps}/*/**/*.test.ts"],
		// Testes de integração exigem Docker e rodam só pelo test:integration.
		exclude: [...configDefaults.exclude, "**/*.integration.test.ts"],
	},
});
