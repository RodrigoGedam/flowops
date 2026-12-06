// Compara o banco migrado com o schema.ts. O db:check não lê o SQL: uma migration
// editada à mão só aparece olhando o catálogo do banco que ela produziu.
import { is, SQL, sql } from "drizzle-orm";
import { getTableConfig, PgDialect, PgTable } from "drizzle-orm/pg-core";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema/tables.js";
import { startTestDatabase, type TestDatabase } from "./testing/index.js";

type Column = {
	name: string;
	type: string;
	notNull: boolean;
	default: string | null;
};

// Toda tabela exportada pelo schema.ts entra na comparação, sem lista manual.
const tables = Object.values(schema)
	.filter((value) => is(value, PgTable))
	.map((table) => {
		const config = getTableConfig(table);
		const schemaName = config.schema ?? "public";
		return {
			schema: schemaName,
			name: config.name,
			label: `${schemaName}.${config.name}`,
			config,
		};
	});
const dialect = new PgDialect();

function quote(identifier: string): string {
	return `"${identifier.replaceAll('"', '""')}"`;
}

async function readColumns(
	client: PoolClient,
	relation: string,
): Promise<Column[]> {
	// O nome da sequência de uma coluna serial depende do nome da tabela. Quando o
	// default usa a sequência da própria coluna, comparamos um rótulo no lugar dele.
	const result = await client.query<Column>(
		`select a.attname as name,
			format_type(a.atttypid, a.atttypmod) as type,
			a.attnotnull as "notNull",
			case
				when pg_get_expr(d.adbin, d.adrelid) = format(
					'nextval(%L::regclass)',
					pg_get_serial_sequence($1, a.attname)::regclass::text
				) then 'nextval(own sequence)'
				else pg_get_expr(d.adbin, d.adrelid)
			end as default
		from pg_attribute a
		left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
		where a.attrelid = to_regclass($1) and a.attnum > 0 and not a.attisdropped
		order by a.attname`,
		[relation],
	);
	return result.rows;
}

async function readPrimaryKey(
	client: PoolClient,
	relation: string,
): Promise<string[]> {
	const result = await client.query<{ name: string }>(
		`select a.attname as name
		from pg_index i
		cross join lateral unnest(i.indkey) with ordinality as key(attnum, position)
		join pg_attribute a on a.attrelid = i.indrelid and a.attnum = key.attnum
		where i.indrelid = to_regclass($1) and i.indisprimary
		order by key.position`,
		[relation],
	);
	return result.rows.map((row) => row.name);
}

function primaryKeyOf({ config }: (typeof tables)[number]): string[] {
	const composite = config.primaryKeys.flatMap((key) =>
		key.columns.map((column) => column.name),
	);
	return composite.length > 0
		? composite
		: config.columns
				.filter((column) => column.primary)
				.map((column) => column.name);
}

// O PostgreSQL reescreve tipos e defaults (ex.: "varchar(10)" vira "character
// varying(10)"). Para comparar iguais com iguais, o próprio banco normaliza o que o
// schema.ts declara, numa tabela temporária que o rollback apaga.
async function expectedColumns(
	client: PoolClient,
	table: (typeof tables)[number],
): Promise<Column[]> {
	const primaryKey = primaryKeyOf(table);
	const definitions = table.config.columns.map((column) => {
		let definition = `${quote(column.name)} ${column.getSQLType()}`;
		if (column.default !== undefined) {
			const value = is(column.default, SQL)
				? column.default
				: sql.param(column.default, column);
			const query = dialect.sqlToQuery(sql`${value}`.inlineParams());
			definition += ` default ${query.sql}`;
		}
		// Toda coluna de chave primária é obrigatória no PostgreSQL.
		if (column.notNull || primaryKey.includes(column.name)) {
			definition += " not null";
		}
		return definition;
	});

	await client.query("begin");
	try {
		await client.query(
			`create temporary table expected_table (${definitions.join(", ")})`,
		);
		return await readColumns(client, "pg_temp.expected_table");
	} finally {
		await client.query("rollback");
	}
}

describe("database catalog", () => {
	let database: TestDatabase;
	let client: PoolClient;

	beforeAll(async () => {
		database = await startTestDatabase();
		client = await database.pool.connect();
	});

	afterAll(async () => {
		client?.release();
		await database?.stop();
	});

	it("has exactly the tables exported by the schema", async () => {
		// O schema "drizzle" é o controle das migrations, não faz parte do schema.ts.
		const result = await client.query<{ name: string }>(
			`select table_schema || '.' || table_name as name
			from information_schema.tables
			where table_type = 'BASE TABLE'
			and table_schema not in ('pg_catalog', 'information_schema', 'drizzle')`,
		);
		const expected = tables.map((table) => table.label);

		expect(expected.length).toBeGreaterThan(0);
		expect(result.rows.map((row) => row.name).sort()).toEqual(
			expected.sort(),
		);
	});

	it.each(tables)(
		"matches columns and primary key of $label",
		async (table) => {
			const relation = `${quote(table.schema)}.${quote(table.name)}`;
			const expected = await expectedColumns(client, table);

			expect(await readColumns(client, relation)).toEqual(expected);
			expect(await readPrimaryKey(client, relation)).toEqual(
				primaryKeyOf(table),
			);
		},
	);
});
