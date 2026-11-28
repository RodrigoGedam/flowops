import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

export default defineConfig(
	globalIgnores(["**/dist/", "**/coverage/"]),
	{
		files: ["**/*.ts", "eslint.config.js"],
		extends: [tseslint.configs.recommendedTypeChecked],
		languageOptions: {
			parserOptions: {
				// O lint usa os mesmos projetos TypeScript do editor.
				projectService: {
					allowDefaultProject: [
						"eslint.config.js",
						"vitest.config.ts",
						"vitest.integration.config.ts",
						"packages/database/drizzle.config.ts",
					],
					defaultProject: "tsconfig.base.json",
				},
			},
		},
	},
	prettier,
);
