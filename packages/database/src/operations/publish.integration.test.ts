// Prova, no banco real, a publicação (direta e do rascunho) e o arquivamento sem
// concorrência: numeração,
// valor normalizado, recusas, isolamento por organização e o código da versão
// imutável. As operações confirmam as próprias transações; cada teste cria os seus
// workflows e não depende do estado deixado por outro.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeErrorCode } from "../errors.js";
import { workflowVersions } from "../schema/tables.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { archiveWorkflow, publishDraft, publishGraph } from "./index.js";
import {
	CYCLE,
	createOrganization,
	createWorkflow,
	G2,
	g1,
	readGraph,
	readGraphText,
	totalVersions,
	versionsOf,
	workflowSnapshot,
} from "./integration-fixtures.js";

describe("publication and archiving", () => {
	let database: TestDatabase;
	let organizationId: string;

	beforeAll(async () => {
		database = await startTestDatabase();
		organizationId = await createOrganization(database.pool);
	});

	afterAll(async () => {
		await database?.stop();
	});

	function publish(
		workflowId: string,
		text: string,
		faultInjectionEnabled = false,
		organization = organizationId,
	) {
		return publishGraph(database.db, {
			organizationId: organization,
			workflowId,
			graph: readGraph(text),
			faultInjectionEnabled,
		});
	}

	describe("publishGraph", () => {
		it("numbers the versions 1 and 2, with a sequence per workflow", async () => {
			const first = await createWorkflow(database.pool, organizationId);
			const second = await createWorkflow(database.pool, organizationId);

			const v1 = await publish(first, g1());
			const v2 = await publish(first, g1());
			const other = await publish(second, g1());

			expect(v1).toMatchObject({ ok: true, number: 1 });
			expect(v2).toMatchObject({ ok: true, number: 2 });
			expect(other).toMatchObject({ ok: true, number: 1 });
			const rows = await versionsOf(database.pool, first);
			expect(rows.map(({ id, number }) => ({ id, number }))).toEqual([
				{ id: v1.ok && v1.versionId, number: 1 },
				{ id: v2.ok && v2.versionId, number: 2 },
			]);
		});

		it("stores the normalized value, not the text: 1e-20000 becomes 0", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);

			const result = await publish(workflowId, g1("50000", "1e-20000"));

			expect(result).toMatchObject({ ok: true, number: 1 });
			const [version] = await versionsOf(database.pool, workflowId);
			expect(version?.graph).toMatchObject({
				schemaVersion: 1,
				nodes: [
					{ id: "t" },
					{ id: "is_priority", config: { value: 50000 } },
					{
						id: "set_priority",
						config: { mapping: { k: { value: 0 } } },
					},
				],
			});
		});

		it("refuses a cycle with ENG-V24 and creates no version", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);

			const result = await publish(workflowId, CYCLE);

			expect(result).toEqual({
				ok: false,
				code: "graph_invalid",
				errors: [
					expect.objectContaining({
						ruleId: "ENG-V24",
						nodeId: "a",
						edgeId: "e2",
					}),
				],
			});
			expect(await versionsOf(database.pool, workflowId)).toEqual([]);
		});

		it("refuses G2 with ENG-V15 when the flag is off and publishes it when on", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);

			const off = await publish(workflowId, G2, false);

			expect(off).toEqual({
				ok: false,
				code: "graph_invalid",
				errors: [expect.objectContaining({ ruleId: "ENG-V15" })],
			});
			expect(await versionsOf(database.pool, workflowId)).toEqual([]);

			const on = await publish(workflowId, G2, true);

			expect(on).toMatchObject({ ok: true, number: 1 });
			expect(await versionsOf(database.pool, workflowId)).toHaveLength(1);
		});

		it("does not change the workflow row", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			const before = await workflowSnapshot(database.pool, workflowId);

			await publish(workflowId, g1());

			expect(await workflowSnapshot(database.pool, workflowId)).toBe(
				before,
			);
		});
	});

	describe("publishDraft", () => {
		function publishSaved(workflowId: string) {
			return publishDraft(database.db, {
				organizationId,
				workflowId,
				faultInjectionEnabled: false,
			});
		}

		async function draftOf(
			workflowId: string,
		): Promise<string | undefined> {
			const result = await database.pool.query<{ draft_graph: string }>(
				"select draft_graph from workflows where id = $1",
				[workflowId],
			);
			return result.rows[0]?.draft_graph;
		}

		it("stores 0 for 1e-20000 and keeps the draft text identical", async () => {
			const text = g1("50000", "1e-20000");
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
				text,
			);

			const result = await publishSaved(workflowId);

			expect(result).toMatchObject({ ok: true, number: 1 });
			const [version] = await versionsOf(database.pool, workflowId);
			expect(version?.graph).toMatchObject({
				nodes: [
					{ id: "t" },
					{ id: "is_priority" },
					{ config: { mapping: { k: { value: 0 } } } },
				],
			});
			expect(await draftOf(workflowId)).toBe(text);
		});

		it("editing the draft afterwards does not change the version (ENG-P03)", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			await publishSaved(workflowId);
			const before = await versionsOf(database.pool, workflowId);

			await database.pool.query(
				"update workflows set draft_graph = $2 where id = $1",
				[workflowId, g1("90000")],
			);

			const after = await versionsOf(database.pool, workflowId);
			expect(after).toEqual(before);
			expect(after[0]?.graph).toMatchObject({
				nodes: [{ id: "t" }, { config: { value: 50000 } }, {}],
			});
		});

		// 36 arrays dentro do gatilho: raiz, `nodes` e o nó somam 3, total de 39 níveis.
		const tooDeep = g1().replace(
			'"config": {} }',
			`"config": {}, "x": ${"[".repeat(36)}${"]".repeat(36)} }`,
		);

		it.each([
			["malformed JSON", '{"schemaVersion": 1, "nodes": [', "malformed"],
			[
				"a repeated member",
				g1().replace(
					'"schemaVersion": 1,',
					'"schemaVersion": 1, "schemaVersion": 1,',
				),
				"duplicate_member",
			],
			["39 levels", tooDeep, "too_deep"],
		])(
			"refuses %s with the reader error and creates no version",
			async (_case, text, kind) => {
				const expected = readGraphText(text);
				expect(expected).toMatchObject({ ok: false, error: { kind } });
				const workflowId = await createWorkflow(
					database.pool,
					organizationId,
					text,
				);

				const result = await publishSaved(workflowId);

				expect(result).toEqual({
					ok: false,
					code: "graph_unreadable",
					error: expected.ok ? undefined : expected.error,
				});
				expect(await versionsOf(database.pool, workflowId)).toEqual([]);
			},
		);
	});

	describe("archiveWorkflow", () => {
		it("fills archived_at and updated_at with the same value", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);

			const result = await archiveWorkflow(database.db, {
				organizationId,
				workflowId,
			});

			const row = await database.pool.query<{
				same: boolean;
				archived_at: Date;
			}>(
				`select archived_at = updated_at as same, archived_at
				from workflows where id = $1`,
				[workflowId],
			);
			expect(row.rows[0]?.same).toBe(true);
			expect(result).toEqual({
				ok: true,
				archivedAt: row.rows[0]?.archived_at,
			});
		});

		it("archiving again returns the original date and writes nothing", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			const first = await archiveWorkflow(database.db, {
				organizationId,
				workflowId,
			});
			const before = await workflowSnapshot(database.pool, workflowId);

			const again = await archiveWorkflow(database.db, {
				organizationId,
				workflowId,
			});

			expect(again).toEqual(first);
			expect(await workflowSnapshot(database.pool, workflowId)).toBe(
				before,
			);
		});

		it("refuses to publish on an archived workflow before validating the graph", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			await archiveWorkflow(database.db, { organizationId, workflowId });

			// O grafo com ciclo daria graph_invalid; o arquivamento vem antes (ENG-P17).
			expect(await publish(workflowId, CYCLE)).toEqual({
				ok: false,
				code: "workflow_archived",
			});
			expect(await publish(workflowId, g1())).toEqual({
				ok: false,
				code: "workflow_archived",
			});
			expect(await versionsOf(database.pool, workflowId)).toEqual([]);
		});

		it("refuses to publish the draft of an archived workflow before reading it", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
				'{"schemaVersion": 1, "nodes": [',
			);
			await archiveWorkflow(database.db, { organizationId, workflowId });

			expect(
				await publishDraft(database.db, {
					organizationId,
					workflowId,
					faultInjectionEnabled: false,
				}),
			).toEqual({ ok: false, code: "workflow_archived" });
			expect(await versionsOf(database.pool, workflowId)).toEqual([]);
		});
	});

	describe("organization isolation", () => {
		const notFound = { ok: false, code: "workflow_not_found" };

		it("answers the same for a workflow of another organization and an unknown ID", async () => {
			const otherOrganization = await createOrganization(database.pool);
			const foreign = await createWorkflow(
				database.pool,
				otherOrganization,
			);
			await publish(foreign, g1(), false, otherOrganization);
			const unknown = randomUUID();
			const before = await workflowSnapshot(database.pool, foreign);
			const versionsBefore = await totalVersions(database.pool);

			for (const workflowId of [foreign, unknown]) {
				expect(await publish(workflowId, g1())).toEqual(notFound);
				expect(
					await publishDraft(database.db, {
						organizationId,
						workflowId,
						faultInjectionEnabled: false,
					}),
				).toEqual(notFound);
				expect(
					await archiveWorkflow(database.db, {
						organizationId,
						workflowId,
					}),
				).toEqual(notFound);
			}

			expect(await workflowSnapshot(database.pool, foreign)).toBe(before);
			expect(await totalVersions(database.pool)).toBe(versionsBefore);
		});
	});

	describe("immutable version", () => {
		it("safeErrorCode returns IM001 for an UPDATE of a version", async () => {
			const workflowId = await createWorkflow(
				database.pool,
				organizationId,
			);
			const published = await publish(workflowId, g1());
			if (!published.ok) throw new Error("publication failed");

			const error: unknown = await database.db
				.update(workflowVersions)
				.set({ number: 99 })
				.where(eq(workflowVersions.id, published.versionId))
				.then(
					() => undefined,
					(caught: unknown) => caught,
				);

			expect(error).toBeInstanceOf(Error);
			expect(safeErrorCode(error)).toBe("IM001");
		});
	});
});
