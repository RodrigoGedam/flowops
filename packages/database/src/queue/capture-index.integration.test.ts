// Prova que a consulta real da captura pode usar o `jobs_capture_idx` e receber dele
// a ordem `(run_at, id)`, sem `Sort`. Com a tabela pequena do teste, o planejador
// preferiria uma leitura sequencial; por isso as alternativas são desligadas só na
// transação do teste (SET LOCAL), e o plano que sobra mostra o que o índice oferece.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rollbackAndRelease } from "../operations/integration-fixtures.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { CAPTURE_QUERY } from "./capture-query.js";

type PlanNode = {
	"Node Type": string;
	"Index Name"?: string;
	Plans?: PlanNode[];
};

function nodesOf(node: PlanNode): PlanNode[] {
	return [node, ...(node.Plans ?? []).flatMap(nodesOf)];
}

describe("capture index", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await startTestDatabase();
	});

	afterAll(async () => {
		await database?.stop();
	});

	it("serves the capture query in (run_at, id) order without a Sort", async () => {
		const client = await database.pool.connect();
		try {
			await client.query("begin");
			await client.query("set local enable_seqscan = off");
			await client.query("set local enable_bitmapscan = off");
			await client.query("set local enable_sort = off");
			const result = await client.query<{
				"QUERY PLAN": [{ Plan: PlanNode }];
			}>(`explain (format json) ${CAPTURE_QUERY}`);
			const [explained] = result.rows[0]?.["QUERY PLAN"] ?? [];
			if (!explained) throw new Error("no plan");
			const nodes = nodesOf(explained.Plan);

			expect(nodes.map((node) => node["Index Name"])).toContain(
				"jobs_capture_idx",
			);
			expect(
				nodes.filter((node) => node["Node Type"].includes("Sort")),
			).toEqual([]);
		} finally {
			await rollbackAndRelease(client);
		}
	});
});
