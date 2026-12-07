// Apoio comum das operações da fila.
//
// A fila usa SQL escrito à mão, enviado pela conexão da transação (`tx.$client`): as
// travas, a ordem dos comandos e o relógio são o assunto destas operações, e o texto
// SQL mostra cada um deles sem tradução. Os valores vão sempre como parâmetros.
import type { QueryResultRow } from "pg";
import { ProjectError } from "../errors.js";
import type { Transaction } from "../operations/workflow-lock.js";

// Duração do lease (ENG-J04 e J05). Uma constante, e não um parâmetro: o heartbeat de
// 5 s e o timeout de 10 s por tentativa (J12) foram dimensionados para ela.
export const LEASE_SECONDS = 30;

// O mesmo valor como intervalo do SQL. É texto fixo, montado de uma constante numérica.
export const LEASE_INTERVAL = `interval '${String(LEASE_SECONDS)} seconds'`;

export async function query<Row extends QueryResultRow>(
	tx: Transaction,
	text: string,
	values: unknown[] = [],
): Promise<{ rows: Row[]; rowCount: number }> {
	const result = await tx.$client.query<Row>(text, values);
	return { rows: result.rows, rowCount: result.rowCount ?? 0 };
}

// Relógio da transação (ENG-J06). É lido num comando próprio, depois da trava na
// linha do job: no mesmo comando do `FOR UPDATE`, o PostgreSQL pode avaliar o
// relógio antes de esperar a trava, e um lease que venceu durante a espera passaria
// por válido.
//
// O valor volta como texto e entra de novo no SQL com `::timestamptz`. Um `Date` do
// JavaScript guarda só milissegundos e perderia os microssegundos do banco: o fim de
// uma tentativa deixaria de ser igual ao início da seguinte.
export async function readClock(tx: Transaction): Promise<string> {
	const { rows } = await query<{ ts: string }>(
		tx,
		"select clock_timestamp()::text as ts",
	);
	const ts = rows[0]?.ts;
	if (ts === undefined) throw new ProjectError("o relógio não foi lido.");
	return ts;
}

// Transições (ENG-S14): cada UPDATE filtra pelo estado de origem, e o número de linhas
// tem de ser o esperado. Outro número é estado inconsistente: a exceção desfaz a
// transação inteira, e nada é gravado. A mensagem cita só a entidade, nunca dados.
export function expectRows(
	actual: number,
	expected: number,
	what: string,
): void {
	if (actual !== expected)
		throw new ProjectError(
			`estado inconsistente: ${what} (${String(actual)} linhas, esperadas ${String(expected)}).`,
		);
}

// Para a transição que devolve a linha alterada: exige exatamente uma e a devolve.
export function single<Row>(
	result: { rows: Row[]; rowCount: number },
	what: string,
): Row {
	const [row] = result.rows;
	expectRows(row === undefined ? 0 : result.rowCount, 1, what);
	return row as Row;
}
