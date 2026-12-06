// Prova o seed fictício. Os IDs do seed são fixos, então cada caso usa um banco novo
// dentro do mesmo contêiner, já migrado, para não depender do estado de outro.
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseConnection } from "../client.js";
import { ProjectError } from "../errors.js";
import { applyMigrations } from "../migrate.js";
import { closeWithin } from "../testing/close-within.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import {
	SEED_ORGANIZATION_ID,
	SEED_WORKFLOW_ID,
	seedLocalData,
} from "./index.js";
import {
	backendPid,
	g1,
	inBackground,
	lockTable,
	rollbackAndRelease,
	versionsOf,
	waiterOf,
	workflowSnapshot,
} from "./integration-fixtures.js";
import { SEED_GRAPH } from "./seed.js";

async function counts(pool: Pool) {
	const result = await pool.query<{
		organizations: number;
		workflows: number;
		versions: number;
	}>(
		`select (select count(*) from organizations)::int as organizations,
			(select count(*) from workflows)::int as workflows,
			(select count(*) from workflow_versions)::int as versions`,
	);
	return result.rows[0];
}

const ONE_OF_EACH = { organizations: 1, workflows: 1, versions: 1 };
const TEST_TIMEOUT_MS = 30_000;

// Organização e workflow do seed já gravados, sem versão.
async function insertSeedRows(pool: Pool, archived = false): Promise<void> {
	await pool.query(
		"insert into organizations (id, name) values ($1, 'Fictitious Org')",
		[SEED_ORGANIZATION_ID],
	);
	await pool.query(
		`insert into workflows
			(id, organization_id, name, draft_graph, draft_layout, archived_at)
		values ($1, $2, 'Seed workflow', $3, '{}', case when $4 then now() end)`,
		[SEED_WORKFLOW_ID, SEED_ORGANIZATION_ID, SEED_GRAPH, archived],
	);
}

describe("seedLocalData", () => {
	let database: TestDatabase;
	let created = 0;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		await database?.stop();
	});

	// Banco vazio e migrado, fechado no fim do caso.
	async function withFreshDatabase(
		run: (connection: DatabaseConnection) => Promise<void>,
	): Promise<void> {
		created += 1;
		const name = `flowops_seed_${created}`;
		await database.pool.query(`create database ${name}`);
		const url = new URL(database.connectionString);
		url.pathname = `/${name}`;
		const connection = createDatabase(url.toString());
		try {
			await applyMigrations(connection.pool);
			await run(connection);
		} finally {
			await closeWithin(connection.close);
		}
	}

	it("creates one organization, one workflow and version 1 of G1, also when run twice", () =>
		withFreshDatabase(async ({ db, pool }) => {
			await seedLocalData(db);
			await seedLocalData(db);

			expect(await counts(pool)).toEqual(ONE_OF_EACH);
			const workflow = await pool.query<{
				organization_id: string;
				draft_graph: string;
				draft_layout: string;
			}>(
				"select organization_id, draft_graph, draft_layout from workflows where id = $1",
				[SEED_WORKFLOW_ID],
			);
			expect(workflow.rows[0]).toEqual({
				organization_id: SEED_ORGANIZATION_ID,
				draft_graph: SEED_GRAPH,
				draft_layout: "{}",
			});
			const [version] = await versionsOf(pool, SEED_WORKFLOW_ID);
			expect(version).toMatchObject({
				organization_id: SEED_ORGANIZATION_ID,
				number: 1,
				graph: {
					schemaVersion: 1,
					nodes: [
						{ id: "t" },
						{ id: "is_priority", config: { value: 50000 } },
						{ id: "set_priority" },
					],
				},
			});
		}));

	it("two runs at the same time leave one of each", () =>
		withFreshDatabase(async ({ db, pool }) => {
			await Promise.all([seedLocalData(db), seedLocalData(db)]);

			expect(await counts(pool)).toEqual(ONE_OF_EACH);
		}));

	it(
		"with the rows already there and no version, the second run waits for the first and one version is created",
		() =>
			withFreshDatabase(async ({ db, pool }) => {
				await insertSeedRows(pool);
				// Para a primeira execução no INSERT da versão, já com o workflow travado.
				const blocker = await lockTable(pool, "workflow_versions");
				let first: Promise<void> | undefined;
				let second: Promise<void> | undefined;
				try {
					const blockerPid = await backendPid(blocker);
					first = inBackground(seedLocalData(db));
					const firstPid = await waiterOf(pool, blockerPid);
					second = inBackground(seedLocalData(db));
					// A segunda espera pela trava do workflow, segura pela primeira.
					await waiterOf(pool, firstPid);
					await blocker.query("commit");

					await first;
					await second;
				} finally {
					try {
						await rollbackAndRelease(blocker);
					} finally {
						await first?.catch(() => undefined);
						await second?.catch(() => undefined);
					}
				}

				expect(await counts(pool)).toEqual(ONE_OF_EACH);
			}),
		TEST_TIMEOUT_MS,
	);

	it("keeps a local edit of the draft", () =>
		withFreshDatabase(async ({ db, pool }) => {
			await seedLocalData(db);
			await pool.query(
				"update workflows set draft_graph = $2 where id = $1",
				[SEED_WORKFLOW_ID, g1("90000")],
			);

			await seedLocalData(db);

			const draft = await pool.query<{ draft_graph: string }>(
				"select draft_graph from workflows where id = $1",
				[SEED_WORKFLOW_ID],
			);
			expect(draft.rows[0]?.draft_graph).toBe(g1("90000"));
			expect(await counts(pool)).toEqual(ONE_OF_EACH);
		}));

	it("throws ProjectError and changes nothing when the workflow is archived without a version", () =>
		withFreshDatabase(async ({ db, pool }) => {
			await insertSeedRows(pool, true);
			const before = await workflowSnapshot(pool, SEED_WORKFLOW_ID);

			await expect(seedLocalData(db)).rejects.toBeInstanceOf(
				ProjectError,
			);

			expect(await workflowSnapshot(pool, SEED_WORKFLOW_ID)).toBe(before);
			expect(await counts(pool)).toEqual({
				organizations: 1,
				workflows: 1,
				versions: 0,
			});
		}));

	it("throws ProjectError when the fixed workflow ID belongs to another organization", () =>
		withFreshDatabase(async ({ db, pool }) => {
			const other = await pool.query<{ id: string }>(
				"insert into organizations (name) values ('Other Fictitious Org') returning id",
			);
			await pool.query(
				`insert into workflows (id, organization_id, name, draft_graph, draft_layout)
				values ($1, $2, 'Foreign workflow', '{}', '{}')`,
				[SEED_WORKFLOW_ID, other.rows[0]?.id],
			);
			const before = await workflowSnapshot(pool, SEED_WORKFLOW_ID);

			await expect(seedLocalData(db)).rejects.toBeInstanceOf(
				ProjectError,
			);

			// A organização do seed, inserida na mesma transação, foi desfeita.
			const seedOrganization = await pool.query(
				"select 1 from organizations where id = $1",
				[SEED_ORGANIZATION_ID],
			);
			expect(seedOrganization.rows).toEqual([]);
			expect(await workflowSnapshot(pool, SEED_WORKFLOW_ID)).toBe(before);
			expect(await counts(pool)).toEqual({
				organizations: 1,
				workflows: 1,
				versions: 0,
			});
		}));
});
