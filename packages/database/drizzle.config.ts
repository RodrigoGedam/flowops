import { defineConfig } from "drizzle-kit";

// Usado por quem desenvolve para gerar migrations (ver README do pacote).
// Sem credenciais de propósito: o schema só chega ao banco por migration versionada.
export default defineConfig({
	dialect: "postgresql",
	schema: "./src/schema/tables.ts",
	out: "./migrations",
});
