// Prova como o inReadCommitted trata a conexão em falhas (FLOW-23B-01): o BEGIN que
// falha não prende a conexão, e o banco que derruba a conexão no meio de uma operação
// não gera exceção não capturada. Cada caso usa um pool próprio, para contar as
// conexões dele sem a interferência das conexões do teste.
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase, type DatabaseConnection } from "../client.js";
import { safeErrorCode } from "../errors.js";
import { closeWithin } from "../testing/close-within.js";
import { startTestDatabase, type TestDatabase } from "../testing/index.js";
import { publishGraph } from "./index.js";
import {
	backendPid,
	createOrganization,
	createWorkflow,
	g1,
	inBackground,
	lockTable,
	readGraph,
	rollbackAndRelease,
	versionsOf,
	waiterOf,
} from "./integration-fixtures.js";

const TEST_TIMEOUT_MS = 30_000;

// Passa por `pool.connect` e entrega cada conexão emprestada a `onConnect`, antes
// de a operação usá-la.
function interceptConnections(
	pool: Pool,
	onConnect: (client: PoolClient) => void,
): void {
	const connect = pool.connect.bind(pool);
	pool.connect = (async () => {
		const client = await connect();
		onConnect(client);
		return client;
	}) as Pool["connect"];
}

describe("inReadCommitted connection handling", () => {
	let database: TestDatabase;
	let organizationId: string;

	beforeAll(async () => {
		database = await startTestDatabase();
		organizationId = await createOrganization(database.pool);
	});

	afterAll(async () => {
		await database?.stop();
	});

	function publishOn(db: DatabaseConnection["db"], workflowId: string) {
		return publishGraph(db, {
			organizationId,
			workflowId,
			graph: readGraph(g1()),
			faultInjectionEnabled: false,
		});
	}

	it(
		"returns and discards the connection when BEGIN fails",
		async () => {
			const own = createDatabase(database.connectionString);
			try {
				const workflowId = await createWorkflow(
					database.pool,
					organizationId,
				);
				const releases: unknown[][] = [];
				let first = true;
				interceptConnections(own.pool, (client) => {
					if (!first) return;
					first = false;
					// O primeiro comando da operação é o BEGIN: ele falha.
					vi.spyOn(client, "query").mockRejectedValueOnce(
						new Error("fictitious BEGIN failure"),
					);
					const release = client.release.bind(client);
					client.release = (...args: Parameters<typeof release>) => {
						releases.push(args);
						release(...args);
					};
				});

				await expect(publishOn(own.db, workflowId)).rejects.toThrow();

				// Devolvida uma vez, com release(true): o pool a descartou.
				expect(releases).toEqual([[true]]);
				expect(own.pool.totalCount).toBe(0);
				// O mesmo pool atende a operação seguinte.
				expect(await publishOn(own.db, workflowId)).toMatchObject({
					ok: true,
					number: 1,
				});
				expect(own.pool.totalCount).toBe(own.pool.idleCount);
			} finally {
				await closeWithin(own.close);
			}
		},
		TEST_TIMEOUT_MS,
	);

	it(
		"survives the connection being terminated during a proven wait",
		async () => {
			const own = createDatabase(database.connectionString);
			const uncaught: unknown[] = [];
			const onUncaught = (error: unknown) => uncaught.push(error);
			process.on("uncaughtException", onUncaught);
			// O aviso da queda: só o código, sem a mensagem nem o objeto do erro.
			const reports = vi
				.spyOn(console, "error")
				.mockImplementation(() => undefined);
			try {
				const workflowId = await createWorkflow(
					database.pool,
					organizationId,
				);
				// O fim de cada conexão emprestada: o pg emite "error" logo antes.
				const ended: Promise<void>[] = [];
				interceptConnections(own.pool, (client) => {
					ended.push(
						new Promise((resolve) => client.once("end", resolve)),
					);
				});
				const blocker = await lockTable(
					database.pool,
					"workflow_versions",
				);
				let publishing: Promise<unknown> | undefined;
				try {
					const blockerPid = await backendPid(blocker);
					publishing = inBackground(publishOn(own.db, workflowId));
					// A publicação travou o workflow e espera no INSERT da versão.
					const publisherPid = await waiterOf(
						database.pool,
						blockerPid,
					);

					await database.pool.query(
						"select pg_terminate_backend($1)",
						[publisherPid],
					);

					const error: unknown = await publishing.then(
						() => undefined,
						(caught: unknown) => caught,
					);
					// O erro original (57P01, conexão encerrada pelo administrador), e
					// não o do ROLLBACK, que falha na conexão já caída.
					expect(safeErrorCode(error)).toBe("57P01");
					await ended[0];
				} finally {
					try {
						await rollbackAndRelease(blocker);
					} finally {
						await publishing?.catch(() => undefined);
					}
				}

				expect(uncaught).toEqual([]);
				// O listener recebeu a queda da conexão (o socket fechado, que o pg emite
				// como "error"); o 57P01 foi para a consulta em espera.
				expect(reports).toHaveBeenCalled();
				for (const call of reports.mock.calls)
					expect(call).toEqual([
						expect.stringMatching(
							/^database: erro de conexão \(código: [0-9A-Za-z]+\)$/,
						),
					]);
				expect(await versionsOf(database.pool, workflowId)).toEqual([]);
				// O mesmo pool atende a operação seguinte, com outra conexão.
				expect(await publishOn(own.db, workflowId)).toMatchObject({
					ok: true,
					number: 1,
				});
			} finally {
				reports.mockRestore();
				process.off("uncaughtException", onUncaught);
				await closeWithin(own.close);
			}
		},
		TEST_TIMEOUT_MS,
	);
});
