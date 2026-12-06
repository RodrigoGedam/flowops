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
import { g1, versionsOf, workflowSnapshot } from "./integration-fixtures.js";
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
			await pool.query(
				"insert into organizations (id, name) values ($1, 'Fictitious Org')",
				[SEED_ORGANIZATION_ID],
			);
			await pool.query(
				`insert into workflows
					(id, organization_id, name, draft_graph, draft_layout, archived_at)
				values ($1, $2, 'Archived', '{}', '{}', now())`,
				[SEED_WORKFLOW_ID, SEED_ORGANIZATION_ID],
			);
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
});
