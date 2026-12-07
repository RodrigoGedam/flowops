// Compara o banco migrado com o schema/tables.ts. O db:check não lê o SQL: uma migration
// editada à mão só aparece olhando o catálogo do banco que ela produziu.
//
// A comparação cobre, em cada tabela: colunas, chave primária, restrições únicas, FKs,
// CHECK e índices. Os objetos que só a migration SQL própria cria (a função de
// imutabilidade, os triggers e a FK com `SET NULL (reprocessed_from)`) entram numa lista
// explícita e pequena, mais abaixo.
import { is, SQL, sql } from "drizzle-orm";
import {
	getTableConfig,
	index,
	integer,
	PgDialect,
	PgArray,
	PgEnumColumn,
	PgEnumObjectColumn,
	pgSchema,
	pgTable,
	PgTable,
	uniqueIndex,
	uniqueKeyName,
	uuid,
	type PgColumn,
} from "drizzle-orm/pg-core";
import type { PoolClient } from "pg";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "vitest";
import * as schema from "./schema/tables.js";
import { startTestDatabase, type TestDatabase } from "./testing/index.js";

type Column = {
	name: string;
	type: string;
	notNull: boolean;
	default: string | null;
};

type ForeignKey = {
	columns: string[];
	refTable: string;
	refColumns: string[];
	onDelete: string;
	onUpdate: string;
	// Colunas do `ON DELETE SET NULL (...)`; vazio quando a ação vale para todas.
	setNullColumns: string[];
	// Um `NOT ENFORCED`, `NOT VALID`, `MATCH FULL` ou `DEFERRABLE` mudam o que a FK
	// garante, sem mudar colunas nem ações.
	enforced: boolean;
	validated: boolean;
	matchType: string;
	deferrable: boolean;
	initiallyDeferred: boolean;
};

// O Drizzle não declara nenhum destes: valem os padrões do PostgreSQL.
const FOREIGN_KEY_DEFAULTS = {
	enforced: true,
	validated: true,
	matchType: "simple",
	deferrable: false,
	initiallyDeferred: false,
};

type Constraint = { name: string; type: string; definition: string };

type Described = {
	table: PgTable;
	schema: string;
	name: string;
	label: string;
	config: ReturnType<typeof getTableConfig>;
};

// O PostgreSQL trunca em silêncio nomes acima de 63 bytes.
const MAX_NAME_BYTES = 63;

function describeTable(table: PgTable): Described {
	const config = getTableConfig(table);
	const schemaName = config.schema ?? "public";
	return {
		table,
		schema: schemaName,
		name: config.name,
		label: `${schemaName}.${config.name}`,
		config,
	};
}

// Toda tabela exportada pelo schema entra na comparação, sem lista manual.
const tables = Object.values(schema)
	.filter((value) => is(value, PgTable))
	.map(describeTable);
const dialect = new PgDialect();

function quote(identifier: string): string {
	return `"${identifier.replaceAll('"', '""')}"`;
}

// Expressão do Drizzle como texto SQL. O modo "indexes" escreve as colunas sem o nome
// da tabela, que não existe na tabela temporária usada para normalizar.
function render(expression: SQL): string {
	return dialect.sqlToQuery(expression.inlineParams(), "indexes").sql;
}

// --- Objetos criados só pela migration SQL própria (0002) -------------------------

// A FK de reprocessamento não vem do schema do Drizzle: o `onDelete` do drizzle-orm
// 0.45 não aceita a lista de colunas do `SET NULL`.
const customForeignKeys = new Map<string, Map<string, ForeignKey>>([
	[
		"public.executions",
		new Map([
			[
				"executions_reprocessed_from_fk",
				{
					columns: ["organization_id", "reprocessed_from"],
					refTable: "public.executions",
					refColumns: ["organization_id", "id"],
					onDelete: "set null",
					onUpdate: "no action",
					setNullColumns: ["reprocessed_from"],
					...FOREIGN_KEY_DEFAULTS,
				},
			],
		]),
	],
]);

// Definição exata da função da migration, como `pg_get_functiondef` a escreve. Um
// trigger intacto que chamasse uma função alterada para devolver OLD deixaria a versão
// editável sem que nenhum trigger mudasse; um `ALTER FUNCTION ... SET search_path`
// também aparece aqui. A chave é schema, nome e argumentos de identidade.
const rejectChangeDefinition = [
	"CREATE OR REPLACE FUNCTION public.workflow_versions_reject_change()",
	" RETURNS trigger",
	" LANGUAGE plpgsql",
	"AS $function$",
	"BEGIN",
	"\tRAISE EXCEPTION 'workflow_versions is immutable' USING ERRCODE = 'IM001';",
	"END;",
	"$function$",
	"",
].join("\n");

const customFunctions = new Map<string, string>([
	["public.workflow_versions_reject_change()", rejectChangeDefinition],
]);

// A chave é a tabela qualificada mais o nome. "O" = habilitado: um trigger desabilitado
// (ALTER TABLE ... DISABLE TRIGGER) manteria a definição e deixaria de proteger.
const customTriggers = new Map<string, string>([
	[
		"public.workflow_versions.workflow_versions_immutable_row_trg",
		"CREATE TRIGGER workflow_versions_immutable_row_trg BEFORE DELETE OR UPDATE ON public.workflow_versions FOR EACH ROW EXECUTE FUNCTION public.workflow_versions_reject_change() (enabled: O)",
	],
	[
		"public.workflow_versions.workflow_versions_immutable_truncate_trg",
		"CREATE TRIGGER workflow_versions_immutable_truncate_trg BEFORE TRUNCATE ON public.workflow_versions FOR EACH STATEMENT EXECUTE FUNCTION public.workflow_versions_reject_change() (enabled: O)",
	],
]);

// --- Leitura do catálogo -----------------------------------------------------------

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

// Chave primária, únicas e CHECK: o próprio banco escreve a definição normalizada.
async function readConstraints(
	client: PoolClient,
	relation: string,
): Promise<Constraint[]> {
	const result = await client.query<Constraint>(
		`select c.conname as name, c.contype::text as type,
			pg_get_constraintdef(c.oid) as definition
		from pg_constraint c
		where c.conrelid = to_regclass($1)
		order by c.conname`,
		[relation],
	);
	return result.rows;
}

const ACTIONS: Record<string, string> = {
	a: "no action",
	r: "restrict",
	c: "cascade",
	n: "set null",
	d: "set default",
};

const MATCH_TYPES: Record<string, string> = {
	s: "simple",
	f: "full",
	p: "partial",
};

async function readForeignKeys(
	client: PoolClient,
	relation: string,
): Promise<Map<string, ForeignKey>> {
	// Nomes das colunas de uma lista de números de coluna, na ordem da lista.
	const names = (keys: string, relationOid: string) =>
		`array(
			select a.attname::text
			from unnest(${keys}) with ordinality as k(attnum, position)
			join pg_attribute a on a.attrelid = ${relationOid} and a.attnum = k.attnum
			order by k.position
		)`;
	const result = await client.query<{
		name: string;
		columns: string[];
		refTable: string;
		refColumns: string[];
		onDelete: string;
		onUpdate: string;
		setNullColumns: string[];
		enforced: boolean;
		validated: boolean;
		matchType: string;
		deferrable: boolean;
		initiallyDeferred: boolean;
	}>(
		`select c.conname as name,
			${names("c.conkey", "c.conrelid")} as columns,
			rn.nspname || '.' || rc.relname as "refTable",
			${names("c.confkey", "c.confrelid")} as "refColumns",
			c.confdeltype::text as "onDelete",
			c.confupdtype::text as "onUpdate",
			${names("coalesce(c.confdelsetcols, '{}'::int2[])", "c.conrelid")} as "setNullColumns",
			c.conenforced as enforced, c.convalidated as validated,
			c.confmatchtype::text as "matchType",
			c.condeferrable as deferrable, c.condeferred as "initiallyDeferred"
		from pg_constraint c
		join pg_class rc on rc.oid = c.confrelid
		join pg_namespace rn on rn.oid = rc.relnamespace
		where c.conrelid = to_regclass($1) and c.contype = 'f'`,
		[relation],
	);
	return new Map(
		result.rows.map((row) => [
			row.name,
			{
				columns: row.columns,
				refTable: row.refTable,
				refColumns: row.refColumns,
				onDelete: ACTIONS[row.onDelete] ?? row.onDelete,
				onUpdate: ACTIONS[row.onUpdate] ?? row.onUpdate,
				setNullColumns: row.setNullColumns,
				enforced: row.enforced,
				validated: row.validated,
				matchType: MATCH_TYPES[row.matchType] ?? row.matchType,
				deferrable: row.deferrable,
				initiallyDeferred: row.initiallyDeferred,
			},
		]),
	);
}

// Índices que não sustentam uma restrição da própria tabela (a chave primária e as
// únicas já foram conferidas como restrições). Um índice independente continua na
// lista mesmo que seja o alvo de uma FK: nesse caso o `conindid` da FK aponta para
// ele, mas a FK não é dona do índice. A definição vem do banco, sem o nome da tabela: o
// que sobra é o método, as colunas e o predicado.
async function readIndexes(
	client: PoolClient,
	relation: string,
): Promise<Map<string, string>> {
	const result = await client.query<{
		name: string;
		quoted: string;
		unique: boolean;
		valid: boolean;
		definition: string;
	}>(
		`select ic.relname as name, quote_ident(ic.relname) as quoted,
			i.indisunique as "unique", i.indisvalid as valid,
			pg_get_indexdef(i.indexrelid) as definition
		from pg_index i
		join pg_class ic on ic.oid = i.indexrelid
		where i.indrelid = to_regclass($1)
		and not exists (
			select 1 from pg_constraint c
			where c.conrelid = i.indrelid and c.conindid = i.indexrelid
			and c.contype in ('p', 'u', 'x')
		)
		order by ic.relname`,
		[relation],
	);
	return new Map(
		result.rows.map((row) => {
			const prefix = `CREATE ${row.unique ? "UNIQUE " : ""}INDEX ${row.quoted} ON `;
			const afterPrefix = row.definition.startsWith(prefix)
				? row.definition.slice(prefix.length)
				: row.definition;
			const using = afterPrefix.indexOf(" USING ");
			const rest =
				using >= 0 ? afterPrefix.slice(using + 1) : afterPrefix;
			return [
				row.name,
				`${row.unique ? "UNIQUE " : ""}${rest}${row.valid ? "" : " [INVALID]"}`,
			];
		}),
	);
}

// Colunas iniciais de cada índice utilizável (válido, sem predicado e sem expressão).
async function readIndexPrefixes(
	client: PoolClient,
	relation: string,
): Promise<string[][]> {
	const result = await client.query<{ columns: string[] }>(
		`select array(
			select a.attname::text
			from unnest(i.indkey::int2[]) with ordinality as k(attnum, position)
			join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
			where k.position <= i.indnkeyatts
			order by k.position
		) as columns
		from pg_index i
		where i.indrelid = to_regclass($1)
		and i.indisvalid and i.indpred is null and i.indexprs is null`,
		[relation],
	);
	return result.rows.map((row) => row.columns);
}

// --- Definição esperada, vinda do Drizzle -----------------------------------------

function primaryKeyOf({ config }: Described): string[] {
	const composite = config.primaryKeys.flatMap((key) =>
		key.columns.map((column) => column.name),
	);
	return composite.length > 0
		? composite
		: config.columns
				.filter((column) => column.primary)
				.map((column) => column.name);
}

// O tipo de elemento de uma coluna de array (`kind[]`, `kind[][]`).
function elementColumn(column: PgColumn): PgColumn {
	return is(column, PgArray) ? elementColumn(column.baseColumn) : column;
}

function enumOf(column: PgColumn) {
	const element = elementColumn(column);
	return is(element, PgEnumColumn) || is(element, PgEnumObjectColumn)
		? element.enum
		: undefined;
}

// Tipo SQL da coluna. O enum vai qualificado pelo schema e entre aspas, e só depois
// vêm as dimensões do array.
function typeOf(column: PgColumn): string {
	if (is(column, PgArray)) {
		return `${typeOf(column.baseColumn)}[${column.size ?? ""}]`;
	}
	const declared = enumOf(column);
	return declared
		? `${quote(declared.schema ?? "public")}.${quote(declared.enumName)}`
		: column.getSQLType();
}

function expectedForeignKeys(described: Described): Map<string, ForeignKey> {
	const result = new Map<string, ForeignKey>();
	for (const foreignKey of described.config.foreignKeys) {
		const reference = foreignKey.reference();
		const foreign = getTableConfig(reference.foreignTable);
		result.set(foreignKey.getName(), {
			columns: reference.columns.map((column) => column.name),
			refTable: `${foreign.schema ?? "public"}.${foreign.name}`,
			refColumns: reference.foreignColumns.map((column) => column.name),
			onDelete: foreignKey.onDelete ?? "no action",
			onUpdate: foreignKey.onUpdate ?? "no action",
			setNullColumns: [],
			...FOREIGN_KEY_DEFAULTS,
		});
	}
	for (const [name, foreignKey] of customForeignKeys.get(described.label) ??
		[]) {
		result.set(name, foreignKey);
	}
	return result;
}

// Nomes declarados no schema: todos explícitos e com até 63 bytes.
function checkNames(described: Described): string[] {
	const problems: string[] = [];
	const named: [string, string | undefined][] = [
		...described.config.foreignKeys.map(
			(foreignKey): [string, string | undefined] => [
				"FK",
				foreignKey.reference().name,
			],
		),
		...described.config.uniqueConstraints.map(
			(unique): [string, string | undefined] => ["única", unique.name],
		),
		...described.config.checks.map(
			(check): [string, string | undefined] => ["CHECK", check.name],
		),
		...described.config.indexes.map(
			(item): [string, string | undefined] => [
				"índice",
				item.config.name,
			],
		),
	];
	for (const [kind, name] of named) {
		if (name === undefined) {
			problems.push(`${described.label}: ${kind} sem nome explícito`);
		} else if (Buffer.byteLength(name) > MAX_NAME_BYTES) {
			problems.push(
				`${described.label}: ${kind} ${name} tem mais de ${MAX_NAME_BYTES} bytes`,
			);
		}
	}
	return problems;
}

// Compara os enums das colunas com o banco. Devolve as diferenças e se algum tipo não
// existe (sem ele, o banco não consegue criar a tabela esperada para normalizar).
async function compareEnums(
	client: PoolClient,
	described: Described,
): Promise<{ problems: string[]; missing: boolean }> {
	const problems: string[] = [];
	let missing = false;
	for (const column of described.config.columns) {
		const declared = enumOf(column);
		if (!declared) {
			continue;
		}
		const name = `${declared.schema ?? "public"}.${quote(declared.enumName)}`;
		const found = await client.query<{ label: string }>(
			`select e.enumlabel as label
			from pg_type t
			join pg_namespace n on n.oid = t.typnamespace
			join pg_enum e on e.enumtypid = t.oid
			where n.nspname = $1 and t.typname = $2
			order by e.enumsortorder`,
			[declared.schema ?? "public", declared.enumName],
		);
		const expected = Object.values(declared.enumValues);
		const actual = found.rows.map((row) => row.label);
		if (actual.length === 0) {
			missing = true;
			problems.push(
				`${described.label}.${column.name}: o enum ${name} não existe no banco`,
			);
		} else if (JSON.stringify(actual) !== JSON.stringify(expected)) {
			problems.push(
				`${described.label}.${column.name}: os valores do enum ${name} diferem (esperado ${JSON.stringify(expected)}, encontrado ${JSON.stringify(actual)})`,
			);
		}
	}
	return { problems, missing };
}

// Roda `run` com `search_path = pg_catalog`: assim o banco escreve todo tipo fora do
// pg_catalog qualificado pelo schema (`public.status`, `outro."Meu Enum"`), e a
// comparação não confunde um enum com o de mesmo nome noutro schema. O SAVEPOINT desfaz
// o `SET LOCAL` e a tabela temporária no fim, mesmo que `run` falhe, sem encerrar a
// transação do chamador. Exige uma transação já aberta (`begin`): fora dela, o
// SAVEPOINT dá 25P01.
async function inQualifiedScope<T>(
	client: PoolClient,
	run: () => Promise<T>,
): Promise<T> {
	await client.query("savepoint catalog_scope");
	try {
		await client.query("set local search_path = pg_catalog");
		return await run();
	} finally {
		await client.query("rollback to savepoint catalog_scope");
		await client.query("release savepoint catalog_scope");
	}
}

// O PostgreSQL reescreve tipos, defaults e expressões. Para comparar iguais com iguais,
// o próprio banco normaliza o que o schema declara, numa tabela temporária desfeita pelo
// ROLLBACK TO SAVEPOINT de `inQualifiedScope`.
async function normalizeExpected(
	client: PoolClient,
	described: Described,
): Promise<{
	columns: Column[];
	constraints: Constraint[];
	indexes: Map<string, string>;
}> {
	const primaryKey = primaryKeyOf(described);
	const parts = described.config.columns.map((column) => {
		let definition = `${quote(column.name)} ${typeOf(column)}`;
		if (column.default !== undefined) {
			const value = is(column.default, SQL)
				? column.default
				: sql.param(column.default, column);
			definition += ` default ${render(sql`${value}`)}`;
		}
		// Toda coluna de chave primária é obrigatória no PostgreSQL.
		if (column.notNull || primaryKey.includes(column.name)) {
			definition += " not null";
		}
		return definition;
	});
	if (primaryKey.length > 0) {
		parts.push(`primary key (${primaryKey.map(quote).join(", ")})`);
	}
	for (const unique of described.config.uniqueConstraints) {
		const columns = unique.columns.map((column) => column.name);
		const name = unique.name ?? uniqueKeyName(described.table, columns);
		parts.push(
			`constraint ${quote(name)} unique${unique.nullsNotDistinct ? " nulls not distinct" : ""} (${columns.map(quote).join(", ")})`,
		);
	}
	for (const check of described.config.checks) {
		parts.push(
			`constraint ${quote(check.name)} check (${render(check.value)})`,
		);
	}
	await client.query(
		`create temporary table expected_table (${parts.join(", ")})`,
	);

	for (const item of described.config.indexes) {
		const { name, columns, unique, method, where } = item.config;
		const options = item.config.with;
		if (
			name === undefined ||
			(options && Object.keys(options).length > 0)
		) {
			throw new Error(
				`${described.label}: índice sem nome ou com WITH não é suportado pela comparação`,
			);
		}
		const items = columns.map((column) => {
			if (is(column, SQL)) {
				return `(${render(column)})`;
			}
			const indexed = column as {
				name?: string;
				indexConfig?: {
					order?: string;
					nulls?: string;
					opClass?: string;
				};
			};
			if (indexed.name === undefined || indexed.indexConfig?.opClass) {
				throw new Error(
					`${described.label}: coluna de índice não suportada pela comparação`,
				);
			}
			return [
				quote(indexed.name),
				indexed.indexConfig?.order,
				indexed.indexConfig?.nulls
					? `nulls ${indexed.indexConfig.nulls}`
					: undefined,
			]
				.filter(Boolean)
				.join(" ");
		});
		await client.query(
			`create ${unique ? "unique " : ""}index ${quote(name)} on expected_table
			using ${method ?? "btree"} (${items.join(", ")})${where ? ` where ${render(where)}` : ""}`,
		);
	}

	return {
		columns: await readColumns(client, "pg_temp.expected_table"),
		constraints: await readConstraints(client, "pg_temp.expected_table"),
		indexes: await readIndexes(client, "pg_temp.expected_table"),
	};
}

// Compara duas coleções por nome e descreve cada diferença em português.
function diffByName(
	label: string,
	expected: Map<string, string>,
	actual: Map<string, string>,
): string[] {
	const problems: string[] = [];
	for (const [name, value] of expected) {
		const found = actual.get(name);
		if (found === undefined) {
			problems.push(
				`${label} ${name}: ausente no banco (esperado ${value})`,
			);
		} else if (found !== value) {
			problems.push(
				`${label} ${name}: esperado ${value}, encontrado ${found}`,
			);
		}
	}
	for (const [name, value] of actual) {
		if (!expected.has(name)) {
			problems.push(
				`${label} ${name}: existe no banco e não está no schema (${value})`,
			);
		}
	}
	return problems;
}

// Compara uma tabela do banco com a definição do Drizzle e devolve as diferenças
// (lista vazia = confere). Exige uma transação já aberta pelo chamador, por causa do
// SAVEPOINT: os testes abrem `begin` antes e `rollback` depois de cada caso.
async function compareTable(
	client: PoolClient,
	table: PgTable,
): Promise<string[]> {
	const described = describeTable(table);
	const problems = checkNames(described);
	const enums = await compareEnums(client, described);
	problems.push(...enums.problems);

	const relation = `${quote(described.schema)}.${quote(described.name)}`;
	const present = await client.query<{ present: boolean }>(
		"select to_regclass($1) is not null as present",
		[relation],
	);
	if (!present.rows[0]?.present) {
		return [
			...problems,
			`${described.label}: a tabela não existe no banco`,
		];
	}
	if (enums.missing) {
		// Sem o enum, o banco não cria a tabela esperada. O problema já foi descrito.
		return problems;
	}

	await inQualifiedScope(client, async () => {
		const expected = await normalizeExpected(client, described);
		const columnsOf = (columns: Column[]) =>
			new Map(
				columns.map((column) => [column.name, JSON.stringify(column)]),
			);
		problems.push(
			...diffByName(
				`${described.label} coluna`,
				columnsOf(expected.columns),
				columnsOf(await readColumns(client, relation)),
			),
		);

		const actualConstraints = await readConstraints(client, relation);
		for (const constraint of actualConstraints) {
			if (!["p", "u", "f", "c", "n"].includes(constraint.type)) {
				problems.push(
					`${described.label}: restrição ${constraint.name} de tipo "${constraint.type}" não é esperada`,
				);
			}
		}
		// A chave primária é conferida pela definição: o nome (`<tabela>_pkey`) é do banco.
		const primaryOf = (constraints: Constraint[]) =>
			constraints.find((constraint) => constraint.type === "p")
				?.definition ?? "(nenhuma)";
		if (primaryOf(expected.constraints) !== primaryOf(actualConstraints)) {
			problems.push(
				`${described.label} chave primária: esperado ${primaryOf(expected.constraints)}, encontrado ${primaryOf(actualConstraints)}`,
			);
		}
		const named = (constraints: Constraint[], type: string) =>
			new Map(
				constraints
					.filter((constraint) => constraint.type === type)
					.map((constraint) => [
						constraint.name,
						constraint.definition,
					]),
			);
		problems.push(
			...diffByName(
				`${described.label} única`,
				named(expected.constraints, "u"),
				named(actualConstraints, "u"),
			),
			...diffByName(
				`${described.label} CHECK`,
				named(expected.constraints, "c"),
				named(actualConstraints, "c"),
			),
		);

		const actualForeignKeys = await readForeignKeys(client, relation);
		const asTexts = (map: Map<string, ForeignKey>) =>
			new Map(
				[...map].map(([name, value]) => [name, JSON.stringify(value)]),
			);
		problems.push(
			...diffByName(
				`${described.label} FK`,
				asTexts(expectedForeignKeys(described)),
				asTexts(actualForeignKeys),
			),
			...diffByName(
				`${described.label} índice`,
				expected.indexes,
				await readIndexes(client, relation),
			),
		);

		// Toda FK precisa de um índice que comece pelas colunas dela (em qualquer ordem):
		// sem ele, apagar ou atualizar o pai varre a tabela filha inteira.
		const prefixes = await readIndexPrefixes(client, relation);
		for (const [name, foreignKey] of actualForeignKeys) {
			const wanted = JSON.stringify([...foreignKey.columns].sort());
			const covered = prefixes.some(
				(columns) =>
					columns.length >= foreignKey.columns.length &&
					JSON.stringify(
						columns.slice(0, foreignKey.columns.length).sort(),
					) === wanted,
			);
			if (!covered) {
				problems.push(
					`${described.label} FK ${name}: nenhum índice começa por (${foreignKey.columns.join(", ")})`,
				);
			}
		}
	});
	return problems;
}

// Função e triggers da migration SQL própria. A lista é explícita: um objeto novo ou
// removido reprova, e uma função alterada também.
async function compareCustomObjects(client: PoolClient): Promise<string[]> {
	return inQualifiedScope(client, async () => {
		// Todas as funções do banco fora dos schemas do sistema, não só as de `public`:
		// uma função a mais, em qualquer schema, reprova.
		const functions = await client.query<{
			name: string;
			definition: string;
		}>(
			`select n.nspname || '.' || p.proname || '('
				|| pg_get_function_identity_arguments(p.oid) || ')' as name,
				pg_get_functiondef(p.oid) as definition
			from pg_proc p
			join pg_namespace n on n.oid = p.pronamespace
			where p.prokind in ('f', 'p')
			and n.nspname not in ('pg_catalog', 'information_schema')
			and n.nspname not like 'pg\\_toast%' and n.nspname not like 'pg\\_temp\\_%'`,
		);
		const actualFunctions = new Map(
			functions.rows.map((row) => [row.name, row.definition]),
		);

		const triggers = await client.query<{
			name: string;
			definition: string;
			enabled: string;
		}>(
			`select n.nspname || '.' || c.relname || '.' || t.tgname as name,
				pg_get_triggerdef(t.oid) as definition,
				t.tgenabled::text as enabled
			from pg_trigger t
			join pg_class c on c.oid = t.tgrelid
			join pg_namespace n on n.oid = c.relnamespace
			where not t.tgisinternal
			and n.nspname not in ('pg_catalog', 'information_schema')`,
		);
		const actualTriggers = new Map(
			triggers.rows.map((row) => [
				row.name,
				`${row.definition} (enabled: ${row.enabled})`,
			]),
		);

		return [
			...diffByName("função", customFunctions, actualFunctions),
			...diffByName("trigger", customTriggers, actualTriggers),
		];
	});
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

	// Cada caso roda numa transação desfeita no fim: as mutações dos testes de
	// adulteração e as tabelas temporárias não vazam para o caso seguinte.
	beforeEach(async () => {
		await client.query("begin");
	});

	afterEach(async () => {
		await client.query("rollback");
	});

	it("has exactly the tables exported by the schema", async () => {
		// O schema "drizzle" é o controle das migrations, não faz parte do schema.
		const result = await client.query<{ name: string }>(
			`select table_schema || '.' || table_name as name
			from information_schema.tables
			where table_type = 'BASE TABLE'
			and table_schema not in ('pg_catalog', 'information_schema', 'drizzle')`,
		);
		const expected = tables.map((table) => table.label);

		expect(expected).toHaveLength(7);
		expect(result.rows.map((row) => row.name).sort()).toEqual(
			expected.sort(),
		);
	});

	it.each(tables)(
		"matches columns, keys, checks and indexes of $label",
		async ({ table }) => {
			expect(await compareTable(client, table)).toEqual([]);
		},
	);

	it("matches the objects created only by the custom migration", async () => {
		expect(await compareCustomObjects(client)).toEqual([]);
	});

	it("leaves no temporary table behind and accepts repeated calls", async () => {
		await compareTable(client, schema.executions);
		await compareTable(client, schema.executions);

		const leaked = await client.query<{ name: string | null }>(
			"select to_regclass('pg_temp.expected_table')::text as name",
		);
		expect(leaked.rows).toEqual([{ name: null }]);
	});

	it("needs a transaction opened by the caller", async () => {
		await client.query("rollback");
		try {
			// SAVEPOINT fora de transação: 25P01 (no_active_sql_transaction).
			await expect(
				compareTable(client, schema.executions),
			).rejects.toMatchObject({ code: "25P01" });
		} finally {
			// O afterEach desfaz uma transação; abre outra para ele.
			await client.query("begin");
		}
	});

	// Adulterações que a comparação precisa acusar. Cada uma é um SQL aplicado no banco
	// migrado, dentro da transação do caso, e desfeito no fim.
	describe("detects tampering", () => {
		const cases: {
			label: string;
			mutation: string;
			table?: PgTable;
			expected: string;
		}[] = [
			{
				label: "a removed CHECK",
				mutation:
					"alter table executions drop constraint executions_status_check",
				table: schema.executions,
				expected: "CHECK executions_status_check: ausente",
			},
			{
				label: "a CHECK added by hand",
				mutation:
					"alter table executions add constraint executions_extra_check check (input is not null)",
				table: schema.executions,
				expected: "CHECK executions_extra_check: existe no banco",
			},
			{
				label: "an altered CHECK expression",
				mutation: `alter table executions drop constraint executions_status_check,
					add constraint executions_status_check check (status in ('queued', 'running', 'succeeded', 'failed', 'canceled'))`,
				table: schema.executions,
				expected: "CHECK executions_status_check: esperado",
			},
			{
				label: "a removed composite foreign key",
				mutation:
					"alter table executions drop constraint executions_version_fk",
				table: schema.executions,
				expected: "FK executions_version_fk: ausente",
			},
			{
				label: "ON DELETE CASCADE changed to NO ACTION",
				mutation: `alter table execution_steps drop constraint execution_steps_execution_fk,
					add constraint execution_steps_execution_fk foreign key (organization_id, execution_id)
					references executions (organization_id, id)`,
				table: schema.executionSteps,
				expected: "FK execution_steps_execution_fk: esperado",
			},
			{
				label: "SET NULL on all columns of the reprocess FK",
				mutation: `alter table executions drop constraint executions_reprocessed_from_fk,
					add constraint executions_reprocessed_from_fk foreign key (organization_id, reprocessed_from)
					references executions (organization_id, id) on delete set null`,
				table: schema.executions,
				expected: "FK executions_reprocessed_from_fk: esperado",
			},
			{
				label: "a removed foreign key index",
				mutation: "drop index step_attempts_step_idx",
				table: schema.stepAttempts,
				expected: "índice step_attempts_step_idx: ausente",
			},
			{
				label: "a foreign key left without an index",
				mutation: "drop index executions_version_idx",
				table: schema.executions,
				expected: "nenhum índice começa por",
			},
			{
				label: "a removed unique constraint",
				mutation:
					"alter table execution_steps drop constraint execution_steps_execution_node_key",
				table: schema.executionSteps,
				expected: "única execution_steps_execution_node_key: ausente",
			},
			{
				label: "a partial index predicate that also covers finished jobs",
				mutation: `drop index jobs_active_execution_idx;
					create unique index jobs_active_execution_idx on jobs (execution_id)
					where status in ('queued', 'running', 'failed')`,
				table: schema.jobs,
				expected: "índice jobs_active_execution_idx: esperado",
			},
			{
				label: "a partial index that lost its predicate",
				mutation: `drop index jobs_active_execution_idx;
					create unique index jobs_active_execution_idx on jobs (execution_id)`,
				table: schema.jobs,
				expected: "índice jobs_active_execution_idx: esperado",
			},
			{
				label: "a capture index predicate that also covers finished jobs",
				mutation: `drop index jobs_capture_idx;
					create index jobs_capture_idx on jobs (run_at, id)
					where status in ('queued', 'running', 'succeeded', 'failed')`,
				table: schema.jobs,
				expected: "índice jobs_capture_idx: esperado",
			},
			{
				label: "a capture index that lost its predicate",
				mutation: `drop index jobs_capture_idx;
					create index jobs_capture_idx on jobs (run_at, id)`,
				table: schema.jobs,
				expected: "índice jobs_capture_idx: esperado",
			},
			{
				label: "a capture index with the columns in another order",
				mutation: `drop index jobs_capture_idx;
					create index jobs_capture_idx on jobs (id, run_at)
					where status in ('queued', 'running')`,
				table: schema.jobs,
				expected: "índice jobs_capture_idx: esperado",
			},
			{
				label: "a removed capture index",
				mutation: "drop index jobs_capture_idx",
				table: schema.jobs,
				expected: "índice jobs_capture_idx: ausente",
			},
			{
				label: "the job foreign key without ON DELETE CASCADE",
				mutation: `alter table jobs drop constraint jobs_step_fk,
					add constraint jobs_step_fk foreign key (organization_id, execution_id, node_id)
					references execution_steps (organization_id, execution_id, node_id)`,
				table: schema.jobs,
				expected: "FK jobs_step_fk: esperado",
			},
			{
				label: "the old execution_steps index added back by hand",
				mutation:
					"create index execution_steps_execution_idx on execution_steps (organization_id, execution_id)",
				table: schema.executionSteps,
				expected:
					"índice execution_steps_execution_idx: existe no banco",
			},
			{
				label: "a changed column type",
				mutation:
					"alter table workflows alter column draft_graph type jsonb using draft_graph::jsonb",
				table: schema.workflows,
				expected: "coluna draft_graph: esperado",
			},
			{
				label: "a removed immutability trigger",
				mutation:
					"drop trigger workflow_versions_immutable_row_trg on workflow_versions",
				expected:
					"trigger public.workflow_versions.workflow_versions_immutable_row_trg: ausente",
			},
			{
				label: "a removed truncate trigger",
				mutation:
					"drop trigger workflow_versions_immutable_truncate_trg on workflow_versions",
				expected:
					"trigger public.workflow_versions.workflow_versions_immutable_truncate_trg: ausente",
			},
			{
				label: "a disabled immutability trigger",
				mutation:
					"alter table workflow_versions disable trigger workflow_versions_immutable_row_trg",
				expected:
					"trigger public.workflow_versions.workflow_versions_immutable_row_trg: esperado",
			},
			{
				label: "a function body that returns OLD without IM001",
				mutation: `create or replace function public.workflow_versions_reject_change() returns trigger
					language plpgsql as $$ begin return old; end; $$`,
				expected:
					"função public.workflow_versions_reject_change(): esperado",
			},
			{
				label: "a function that gained a search_path setting",
				mutation:
					"alter function public.workflow_versions_reject_change() set search_path = pg_catalog",
				expected:
					"função public.workflow_versions_reject_change(): esperado",
			},
			{
				label: "an extra function in another schema",
				mutation: `create schema extra_probe;
					create function extra_probe.helper() returns int language sql as 'select 1'`,
				expected: "função extra_probe.helper(): existe no banco",
			},
			{
				label: "a foreign key made NOT ENFORCED",
				mutation:
					"alter table executions alter constraint executions_version_fk not enforced",
				table: schema.executions,
				expected: "FK executions_version_fk: esperado",
			},
			{
				label: "the reprocess foreign key changed to MATCH FULL",
				mutation: `alter table executions drop constraint executions_reprocessed_from_fk,
					add constraint executions_reprocessed_from_fk foreign key (organization_id, reprocessed_from)
					references executions (organization_id, id) match full
					on delete set null (reprocessed_from)`,
				table: schema.executions,
				expected: "FK executions_reprocessed_from_fk: esperado",
			},
			{
				label: "a foreign key made deferrable",
				mutation:
					"alter table executions alter constraint executions_workflow_fk deferrable initially deferred",
				table: schema.executions,
				expected: "FK executions_workflow_fk: esperado",
			},
		];

		it.each(cases)("$label", async (item) => {
			await client.query(item.mutation);

			// Sem `table`, o caso é um objeto da migration SQL própria.
			const problems = item.table
				? await compareTable(client, item.table)
				: await compareCustomObjects(client);

			expect(problems.length).toBeGreaterThan(0);
			expect(problems.join("\n")).toContain(item.expected);
		});

		it("reports a name above 63 bytes", () => {
			const longName = "a".repeat(64);
			const probe = pgSchema("catalog_probe").table(
				"long_name_probe",
				{ id: uuid("id").primaryKey() },
				(self) => [index(longName).on(self.id)],
			);

			expect(checkNames(describeTable(probe))).toEqual([
				`catalog_probe.long_name_probe: índice ${longName} tem mais de 63 bytes`,
			]);
		});
	});

	// R2-04: enum com nome entre aspas, num schema fora do `search_path`.
	describe("enum outside the search_path", () => {
		const probeSchema = pgSchema("catalog_probe");
		const probeKind = probeSchema.enum("Probe Kind", ["draft", "live"]);
		const probeItems = probeSchema.table("probe_items", {
			id: uuid("id")
				.primaryKey()
				.default(sql`uuidv7()`),
			kind: probeKind("kind").notNull(),
		});

		const createTable = (type: string) =>
			client.query(
				`create table catalog_probe.probe_items (
					id uuid primary key default uuidv7(),
					kind ${type} not null
				)`,
			);

		beforeEach(async () => {
			await client.query("create schema catalog_probe");
		});

		it("accepts a table that matches the definition", async () => {
			await client.query(
				`create type catalog_probe."Probe Kind" as enum ('draft', 'live')`,
			);
			await createTable('catalog_probe."Probe Kind"');

			expect(await compareTable(client, probeItems)).toEqual([]);
		});

		it("rejects a missing enum with a clear message", async () => {
			await createTable("text");

			expect(await compareTable(client, probeItems)).toEqual([
				'catalog_probe.probe_items.kind: o enum catalog_probe."Probe Kind" não existe no banco',
			]);
		});

		it("rejects different enum values with a clear message", async () => {
			await client.query(
				`create type catalog_probe."Probe Kind" as enum ('draft', 'archived')`,
			);
			await createTable('catalog_probe."Probe Kind"');

			expect(await compareTable(client, probeItems)).toEqual([
				'catalog_probe.probe_items.kind: os valores do enum catalog_probe."Probe Kind" diferem (esperado ["draft","live"], encontrado ["draft","archived"])',
			]);
		});

		it("rejects a column that uses the enum of the same name in another schema", async () => {
			await client.query(
				`create type catalog_probe."Probe Kind" as enum ('draft', 'live')`,
			);
			await client.query(
				`create type public."Probe Kind" as enum ('draft', 'live')`,
			);
			await createTable('public."Probe Kind"');

			const problems = await compareTable(client, probeItems);

			expect(problems).toHaveLength(1);
			expect(problems[0]).toContain("coluna kind: esperado");
			// O texto da coluna é JSON: as aspas do nome do enum aparecem com barra.
			expect(problems[0]).toContain('catalog_probe.\\"Probe Kind\\"');
		});

		// FLOW-23A-04: o enum também vale quando a coluna é um array dele. O tipo do
		// elemento é qualificado e posto entre aspas antes das dimensões.
		describe("as array elements", () => {
			const probeArrays = probeSchema.table("probe_arrays", {
				id: uuid("id")
					.primaryKey()
					.default(sql`uuidv7()`),
				kinds: probeKind("kinds").array().notNull(),
				grid: probeKind("grid").array().array().notNull(),
			});

			const createArrays = (type: string) =>
				client.query(
					`create table catalog_probe.probe_arrays (
						id uuid primary key default uuidv7(),
						kinds ${type}[] not null,
						grid ${type}[][] not null
					)`,
				);

			it("accepts arrays of the enum, with one and two dimensions", async () => {
				await client.query(
					`create type catalog_probe."Probe Kind" as enum ('draft', 'live')`,
				);
				await createArrays('catalog_probe."Probe Kind"');

				expect(await compareTable(client, probeArrays)).toEqual([]);
			});

			it("rejects different values in the enum of an array column", async () => {
				await client.query(
					`create type catalog_probe."Probe Kind" as enum ('draft', 'archived')`,
				);
				await createArrays('catalog_probe."Probe Kind"');

				const problems = await compareTable(client, probeArrays);

				expect(problems).toHaveLength(2);
				expect(problems.join("\n")).toContain(
					'catalog_probe.probe_arrays.kinds: os valores do enum catalog_probe."Probe Kind" diferem',
				);
			});

			it("rejects a missing enum behind an array column", async () => {
				await createArrays("text");

				expect(await compareTable(client, probeArrays)).toEqual([
					'catalog_probe.probe_arrays.kinds: o enum catalog_probe."Probe Kind" não existe no banco',
					'catalog_probe.probe_arrays.grid: o enum catalog_probe."Probe Kind" não existe no banco',
				]);
			});

			it("rejects an array of the enum of the same name in another schema", async () => {
				await client.query(
					`create type catalog_probe."Probe Kind" as enum ('draft', 'live')`,
				);
				await client.query(
					`create type public."Probe Kind" as enum ('draft', 'live')`,
				);
				await createArrays('public."Probe Kind"');

				const problems = await compareTable(client, probeArrays);

				expect(problems).toHaveLength(2);
				expect(problems.join("\n")).toContain("coluna kinds: esperado");
			});
		});
	});

	// FLOW-23A-05: um índice independente que serve de alvo de uma FK não sustenta uma
	// restrição da própria tabela e precisa continuar na comparação.
	describe("independent index that is a foreign key target", () => {
		const column = () => integer("a").notNull();
		const withoutIndex = pgTable("idx_probe_parent", { a: column() });
		const withIndex = pgTable(
			"idx_probe_parent",
			{ a: column() },
			(self) => [uniqueIndex("idx_probe_parent_a_idx").on(self.a)],
		);

		beforeEach(async () => {
			await client.query(
				"create table idx_probe_parent (a integer not null)",
			);
			await client.query(
				"create unique index idx_probe_parent_a_idx on idx_probe_parent (a)",
			);
			await client.query(
				`create table idx_probe_child (
					a integer not null,
					constraint idx_probe_child_fk foreign key (a) references idx_probe_parent (a)
				)`,
			);
		});

		it("accepts the table when the index is declared", async () => {
			expect(await compareTable(client, withIndex)).toEqual([]);
		});

		it("reports the index when the schema does not declare it", async () => {
			expect(await compareTable(client, withoutIndex)).toEqual([
				"public.idx_probe_parent índice idx_probe_parent_a_idx: existe no banco e não está no schema (UNIQUE USING btree (a))",
			]);
		});
	});
});
