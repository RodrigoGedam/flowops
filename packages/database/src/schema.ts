import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Tabela canária: só prova o caminho schema -> migration -> banco.
// Sai numa migration de remoção na 2.3a, quando entrar o schema real.
export const databaseCanary = pgTable("database_canary", {
	// uuidv7() começa pelo instante de criação: IDs novos ficam próximos no índice,
	// ao contrário dos aleatórios de gen_random_uuid(). Em troca, o ID revela
	// aproximadamente quando a linha foi criada (ADR 0008).
	id: uuid("id")
		.primaryKey()
		.default(sql`uuidv7()`),
	label: text("label").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true })
		.notNull()
		.defaultNow(),
});
