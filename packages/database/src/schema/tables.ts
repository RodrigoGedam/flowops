// Schema real do MVP (subetapas 2.3a, 2.4a e 2.5b): sete tabelas, com as invariantes garantidas
// pelo próprio banco. Fica num arquivo só, para o drizzle-kit e o db:check não
// precisarem resolver imports entre arquivos do schema.
//
// Convenções (ADR 0008 e ordem 2.3a):
// - toda tabela tem `id` UUIDv7 gerado pelo banco e `created_at`;
// - toda FK, única, CHECK e índice tem nome explícito, com no máximo 63 bytes: o
//   PostgreSQL corta nomes maiores em silêncio, e os nomes automáticos do Drizzle
//   para FKs compostas passam disso;
// - estados e códigos são `text` com CHECK, não enum (veja "Estados" abaixo).
import { sql } from "drizzle-orm";
import {
	check,
	foreignKey,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

// uuidv7() começa pelo instante de criação: IDs novos ficam próximos no índice,
// ao contrário dos aleatórios de gen_random_uuid(). Em troca, o ID revela
// aproximadamente quando a linha foi criada (ADR 0008).
const id = () =>
	uuid("id")
		.primaryKey()
		.default(sql`uuidv7()`);

const createdAt = () =>
	timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Estados e códigos de erro
// -------------------------
// Estados são `text` com CHECK, e não enum do PostgreSQL: acrescentar ou tirar um
// valor de um CHECK é uma migration simples, enquanto `ALTER TYPE ... ADD VALUE`
// tem restrições e não remove valor. `canceled` fica de fora porque nenhum ator o
// grava no MVP (engine.md, seção 5).
//
// `error_code` só tem o formato conferido (letras minúsculas e `_`). A lista
// fechada de códigos (ENG-J09) mora no motor: repeti-la no banco criaria duas
// fontes que podem divergir, e cada código novo exigiria uma migration.

// Organização (mínima): a 3.1 acrescenta usuários e memberships sem mexer aqui.
export const organizations = pgTable("organizations", {
	id: id(),
	createdAt: createdAt(),
	name: text("name").notNull(),
});

// Isolamento por organização
// --------------------------
// Cada tabela filha tem `organization_id` e aponta para o pai por uma FK composta
// `(organization_id, <pai>_id)`. Para isso o pai tem a restrição única
// `(organization_id, id)`. Resultado: o banco recusa uma linha ligada a um pai de
// outra organização, mesmo que o código da aplicação esqueça um filtro.
export const workflows = pgTable(
	"workflows",
	{
		id: id(),
		createdAt: createdAt(),
		organizationId: uuid("organization_id").notNull(),
		name: text("name").notNull(),
		// O rascunho é `text`: volta byte a byte como foi enviado, inclusive números
		// como `1e-20000`, espaços e ordem de chaves. `jsonb` normalizaria tudo isso
		// (ADR 0006). Sem valor padrão: o conteúdo inicial é decidido na 3.6.
		draftGraph: text("draft_graph").notNull(),
		draftLayout: text("draft_layout").notNull(),
		archivedAt: timestamp("archived_at", { withTimezone: true }),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		foreignKey({
			name: "workflows_organization_fk",
			columns: [table.organizationId],
			foreignColumns: [organizations.id],
		}),
		// Exigida pelas FKs compostas dos filhos. Também serve de índice da FK acima,
		// porque começa por `organization_id`.
		unique("workflows_organization_id_key").on(
			table.organizationId,
			table.id,
		),
	],
);

export const workflowVersions = pgTable(
	"workflow_versions",
	{
		id: id(),
		createdAt: createdAt(),
		organizationId: uuid("organization_id").notNull(),
		workflowId: uuid("workflow_id").notNull(),
		number: integer("number").notNull(),
		// A versão é `jsonb`: guarda o valor normalizado que sai do leitor, com os
		// números já convertidos para `Number` (ENG-P02, ADR 0006). O texto original
		// nunca é gravado aqui.
		graph: jsonb("graph").notNull(),
	},
	(table) => [
		foreignKey({
			name: "workflow_versions_workflow_fk",
			columns: [table.organizationId, table.workflowId],
			foreignColumns: [workflows.organizationId, workflows.id],
		}),
		// Numeração em sequência por workflow, sem repetição (ENG-P02).
		unique("workflow_versions_workflow_number_key").on(
			table.workflowId,
			table.number,
		),
		// Exigida pela FK da execução: com `workflow_id` na chave, a execução só pode
		// apontar uma versão do próprio workflow (ENG-P04). Também serve de índice da
		// FK desta tabela, porque começa por `(organization_id, workflow_id)`.
		unique("workflow_versions_org_workflow_id_key").on(
			table.organizationId,
			table.workflowId,
			table.id,
		),
		check("workflow_versions_number_check", sql`${table.number} >= 1`),
	],
);

// A FK `(organization_id, reprocessed_from)` -> `executions(organization_id, id)`
// NÃO está aqui: ela usa `ON DELETE SET NULL (reprocessed_from)`, e o `onDelete`
// do drizzle-orm 0.45 só aceita a ação, sem lista de colunas. Ela vive na migration
// SQL própria (0002). O índice dela, sim, está aqui.
export const executions = pgTable(
	"executions",
	{
		id: id(),
		createdAt: createdAt(),
		organizationId: uuid("organization_id").notNull(),
		workflowId: uuid("workflow_id").notNull(),
		versionId: uuid("version_id").notNull(),
		status: text("status").notNull(),
		triggerKind: text("trigger_kind").notNull(),
		reprocessedFrom: uuid("reprocessed_from"),
		// Pelo ENG-P07, o input pode ser o JSON `null`. `'null'::jsonb` é um valor
		// válido desta coluna e é diferente do NULL do SQL, que é recusado. Cuidado:
		// o Drizzle grava um `null` do JavaScript como NULL do SQL. Quem grava o input
		// (disparo e reprocessamento) precisa gravar o valor JSON.
		input: jsonb("input").notNull(),
		finishedAt: timestamp("finished_at", { withTimezone: true }),
	},
	(table) => [
		// As duas FKs compostas abaixo são servidas pelo índice `executions_version_idx`:
		// ele começa por `(organization_id, workflow_id)`, que é a primeira FK.
		foreignKey({
			name: "executions_workflow_fk",
			columns: [table.organizationId, table.workflowId],
			foreignColumns: [workflows.organizationId, workflows.id],
		}),
		foreignKey({
			name: "executions_version_fk",
			columns: [table.organizationId, table.workflowId, table.versionId],
			foreignColumns: [
				workflowVersions.organizationId,
				workflowVersions.workflowId,
				workflowVersions.id,
			],
		}),
		// Exigida pelas FKs que apontam para execuções (etapas e reprocessamento).
		unique("executions_organization_id_key").on(
			table.organizationId,
			table.id,
		),
		index("executions_version_idx").on(
			table.organizationId,
			table.workflowId,
			table.versionId,
		),
		index("executions_reprocessed_from_idx").on(
			table.organizationId,
			table.reprocessedFrom,
		),
		check(
			"executions_status_check",
			sql`${table.status} in ('queued', 'running', 'succeeded', 'failed')`,
		),
		check(
			"executions_trigger_kind_check",
			sql`${table.triggerKind} in ('manual', 'reprocess')`,
		),
		// Execução terminal tem `finished_at`; as demais não (seção 5).
		check(
			"executions_finished_at_check",
			sql`(${table.finishedAt} is not null) = (${table.status} in ('succeeded', 'failed'))`,
		),
		// Só um reprocessamento tem origem. Depois da retenção (ENG-R06) a origem some
		// e `reprocessed_from` volta a ser nulo, por isso o `reprocess` aceita nulo.
		check(
			"executions_reprocessed_from_kind_check",
			sql`${table.triggerKind} = 'reprocess' or ${table.reprocessedFrom} is null`,
		),
		check(
			"executions_reprocessed_from_self_check",
			sql`${table.reprocessedFrom} <> ${table.id}`,
		),
	],
);

export const executionSteps = pgTable(
	"execution_steps",
	{
		id: id(),
		createdAt: createdAt(),
		organizationId: uuid("organization_id").notNull(),
		executionId: uuid("execution_id").notNull(),
		nodeId: text("node_id").notNull(),
		status: text("status").notNull(),
		skipReason: text("skip_reason"),
		output: jsonb("output"),
		errorCode: text("error_code"),
		// Campo e caminho de um `transform_path_missing` (ENG-T04, 2.5b). Vêm da
		// configuração do grafo, nunca do input. Não há colunas iguais nas tentativas:
		// esse erro nunca tem retentativa, então a tentativa que falhou é sempre a última.
		errorField: text("error_field"),
		errorPath: text("error_path"),
	},
	(table) => [
		// Apagar a execução (retenção, ENG-R06) apaga as etapas.
		foreignKey({
			name: "execution_steps_execution_fk",
			columns: [table.organizationId, table.executionId],
			foreignColumns: [executions.organizationId, executions.id],
		}).onDelete("cascade"),
		// Uma etapa por nó em cada execução (ENG-J01).
		unique("execution_steps_execution_node_key").on(
			table.executionId,
			table.nodeId,
		),
		// Exigida pela FK das tentativas.
		unique("execution_steps_organization_id_key").on(
			table.organizationId,
			table.id,
		),
		// Exigida pela FK dos jobs (2.4a), que liga o job à etapa do mesmo nó na mesma
		// organização. Também serve de índice da FK desta tabela para a execução,
		// porque começa por `(organization_id, execution_id)`: por isso o antigo
		// `execution_steps_execution_idx`, com só essas duas colunas, saiu.
		unique("execution_steps_org_execution_node_key").on(
			table.organizationId,
			table.executionId,
			table.nodeId,
		),
		// ENG-G02: mesmo formato do ID do nó no grafo.
		check(
			"execution_steps_node_id_check",
			sql`${table.nodeId} ~ '^[A-Za-z0-9_-]{1,64}$'`,
		),
		check(
			"execution_steps_status_check",
			sql`${table.status} in ('queued', 'running', 'succeeded', 'failed', 'skipped')`,
		),
		check(
			"execution_steps_skip_reason_check",
			sql`${table.skipReason} in ('branch_not_taken', 'upstream_failed')`,
		),
		// "Se e só se": o motivo existe exatamente quando a etapa foi pulada.
		check(
			"execution_steps_skip_reason_state_check",
			sql`(${table.skipReason} is not null) = (${table.status} = 'skipped')`,
		),
		// A saída existe exatamente quando a etapa terminou com sucesso. O JSON `null`
		// também conta como saída preenchida; só o NULL do SQL é "sem saída".
		check(
			"execution_steps_output_state_check",
			sql`(${table.output} is not null) = (${table.status} = 'succeeded')`,
		),
		check(
			"execution_steps_error_code_check",
			sql`${table.errorCode} ~ '^[a-z][a-z_]{0,63}$'`,
		),
		check(
			"execution_steps_error_code_state_check",
			sql`(${table.errorCode} is not null) = (${table.status} = 'failed')`,
		),
		// Campo e caminho existem exatamente quando o código é `transform_path_missing`.
		// A comparação usa `is not distinct from`, e não `=`: com `error_code` nulo, o
		// `=` daria nulo, o CHECK inteiro ficaria nulo, e o PostgreSQL aceita a linha
		// quando o CHECK é nulo. Uma etapa sem código e com campo passaria.
		check(
			"execution_steps_error_field_check",
			sql`(${table.errorField} is not null) = (${table.errorCode} is not distinct from 'transform_path_missing')`,
		),
		check(
			"execution_steps_error_path_check",
			sql`(${table.errorPath} is not null) = (${table.errorCode} is not distinct from 'transform_path_missing')`,
		),
	],
);

// Fila de jobs no próprio PostgreSQL (ADR 0002, engine.md seção 6). Um job leva
// uma etapa ao worker; a captura, o lease e o fencing são da 2.4b.
export const jobs = pgTable(
	"jobs",
	{
		id: id(),
		createdAt: createdAt(),
		organizationId: uuid("organization_id").notNull(),
		executionId: uuid("execution_id").notNull(),
		nodeId: text("node_id").notNull(),
		status: text("status").notNull(),
		// Sem valor padrão: quem grava informa o relógio. O disparo usa
		// clock_timestamp(), e não o now() do início da transação.
		runAt: timestamp("run_at", { withTimezone: true }).notNull(),
		attemptCount: integer("attempt_count").notNull().default(0),
		leaseToken: uuid("lease_token"),
		lockedUntil: timestamp("locked_until", { withTimezone: true }),
	},
	(table) => [
		// O job aponta a etapa do mesmo nó, na mesma execução e organização: não
		// existe job sem etapa, nem ligado a uma etapa de outra organização. Apagar a
		// execução apaga as etapas e, por elas, os jobs.
		foreignKey({
			name: "jobs_step_fk",
			columns: [table.organizationId, table.executionId, table.nodeId],
			foreignColumns: [
				executionSteps.organizationId,
				executionSteps.executionId,
				executionSteps.nodeId,
			],
		}).onDelete("cascade"),
		// Um job por etapa (ENG-J01 e J08): retentativas reutilizam o job, e um
		// sucessor duplicado é recusado aqui.
		unique("jobs_execution_node_key").on(table.executionId, table.nodeId),
		// Índice da FK acima, que começa pelas mesmas três colunas. É um índice
		// comum: a unicidade já vem da única acima, e uma segunda única daria duas
		// constraints diferentes para a mesma violação.
		index("jobs_step_idx").on(
			table.organizationId,
			table.executionId,
			table.nodeId,
		),
		// No máximo um job ativo por execução (ENG-S15). O MVP executa uma etapa de
		// cada vez: a conclusão (queue/record-result.ts) termina o job atual antes de
		// inserir o sucessor, na mesma transação, ou este índice recusaria a inserção.
		// Ramos paralelos, se um dia existirem, exigem remover este índice.
		uniqueIndex("jobs_active_execution_idx")
			.on(table.executionId)
			.where(sql`${table.status} in ('queued', 'running')`),
		// Índice da captura (2.4b). A consulta ordena por `(run_at, id)` e filtra por
		// estado e relógio. O índice dá essa ordem pronta, sem `Sort`, e só guarda os
		// jobs ativos: os terminados, que são a maioria com o tempo, ficam de fora.
		// O `clock_timestamp()` é volátil e não pode entrar no predicado de um índice;
		// ele fica como filtro na consulta.
		index("jobs_capture_idx")
			.on(table.runAt, table.id)
			.where(sql`${table.status} in ('queued', 'running')`),
		check(
			"jobs_status_check",
			sql`${table.status} in ('queued', 'running', 'succeeded', 'failed')`,
		),
		// 0 antes da primeira captura; no máximo 4 tentativas (ENG-J11).
		check(
			"jobs_attempt_count_check",
			sql`${table.attemptCount} between 0 and 4`,
		),
		// Um job capturado já começou uma tentativa.
		check(
			"jobs_running_attempt_check",
			sql`${table.status} <> 'running' or ${table.attemptCount} >= 1`,
		),
		// O lease existe exatamente quando o job está `running`: token e prazo juntos.
		check(
			"jobs_lease_token_state_check",
			sql`(${table.leaseToken} is not null) = (${table.status} = 'running')`,
		),
		check(
			"jobs_locked_until_state_check",
			sql`(${table.lockedUntil} is not null) = (${table.status} = 'running')`,
		),
	],
);

export const stepAttempts = pgTable(
	"step_attempts",
	{
		id: id(),
		createdAt: createdAt(),
		organizationId: uuid("organization_id").notNull(),
		stepId: uuid("step_id").notNull(),
		number: integer("number").notNull(),
		status: text("status").notNull(),
		errorCode: text("error_code"),
		// Sem valor padrão: a captura da 2.4b grava o relógio da transação.
		startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
		finishedAt: timestamp("finished_at", { withTimezone: true }),
	},
	(table) => [
		foreignKey({
			name: "step_attempts_step_fk",
			columns: [table.organizationId, table.stepId],
			foreignColumns: [executionSteps.organizationId, executionSteps.id],
		}).onDelete("cascade"),
		unique("step_attempts_step_number_key").on(table.stepId, table.number),
		index("step_attempts_step_idx").on(table.organizationId, table.stepId),
		// No máximo 4 tentativas: 1 inicial e 3 retentativas (ENG-J11).
		check(
			"step_attempts_number_check",
			sql`${table.number} between 1 and 4`,
		),
		check(
			"step_attempts_status_check",
			sql`${table.status} in ('running', 'succeeded', 'failed', 'abandoned')`,
		),
		// Tentativa em andamento não terminou; as demais terminaram.
		check(
			"step_attempts_finished_at_check",
			sql`(${table.finishedAt} is null) = (${table.status} = 'running')`,
		),
		check(
			"step_attempts_error_code_check",
			sql`${table.errorCode} ~ '^[a-z][a-z_]{0,63}$'`,
		),
		// `failed` e `abandoned` (ENG-J13 usa `lease_expired`) têm código.
		check(
			"step_attempts_error_code_state_check",
			sql`(${table.errorCode} is not null) = (${table.status} in ('failed', 'abandoned'))`,
		),
	],
);
