// Fencing do lease (ENG-J06) e heartbeat (ENG-J05).
import {
	inReadCommitted,
	type Database,
	type Transaction,
} from "../operations/workflow-lock.js";
import type {
	Lease,
	LeasedJob,
	LeaseLost,
	RenewLeaseResult,
} from "./results.js";
import { LEASE_INTERVAL, query, readClock, single } from "./sql.js";

// Um objeto novo a cada recusa: quem recebe pode guardá-lo ou alterá-lo sem afetar
// as outras respostas.
function leaseLost(): LeaseLost {
	return { ok: false, code: "lease_lost" };
}

// Formato do token que a captura devolve: o texto de um `uuid` do PostgreSQL, sempre
// em minúsculas.
const LEASE_TOKEN_FORMAT =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Um token fora desse formato não pode ser o de nenhum lease. Ele vira `null` antes de
// ir ao banco: a comparação com `null` nunca confere, e o resultado é `lease_lost`.
// Enviado como estava, um token com U+0000 faria o PostgreSQL lançar `22021` em vez
// de responder `lease_lost` (FLOW-24B-05).
function wellFormedToken(token: unknown): string | null {
	return typeof token === "string" && LEASE_TOKEN_FORMAT.test(token)
		? token
		: null;
}

// Único caminho para gravar em nome de um worker: heartbeat, conclusão, retentativa
// e falha passam por aqui (ENG-J06). Numa transação só:
//
// 1. Trava a linha do job com `SELECT ... FOR UPDATE`, sem SKIP LOCKED. Ao contrário
//    da captura, que pode pegar qualquer job e por isso pula os travados, o fencing é
//    sobre um job certo: se outra transação o segura, é preciso esperar por ela e
//    decidir com o resultado dela. Pular seria responder sem saber.
// 2. Lê o relógio num comando seguinte. Se a trava esperou, o relógio já inclui a
//    espera, e um lease que venceu nela é visto como vencido.
// 3. Confere, no SQL, as três condições: `running`, o mesmo `lease_token` e
//    `locked_until` estritamente maior que o relógio. O prazo sozinho não basta: depois
//    que o lease de A vence, B recaptura o job e ganha um prazo novo e válido. É o
//    token que diz que o lease é de B, e não de A. O token é comparado como texto, e
//    um token fora do formato chega como `null` (wellFormedToken): ele não confere e
//    dá `lease_lost`. Convertido para `uuid`, um valor que não é UUID faria o
//    PostgreSQL lançar 22P02 com o valor recebido na mensagem, e nenhuma mensagem de
//    erro pode trazer um token.
// 4. Chama `run` na mesma transação, com o job e o relógio lido.
//
// O lease pode vencer enquanto `run` executa, e a gravação continua valendo: a
// conferência foi feita com o lease válido, e a linha segue travada até o fim da
// transação. Nesse meio-tempo, a captura pula a linha travada e não entrega o job a
// outro worker; depois do commit, quem recapturar encontra o que foi gravado.
//
// Uma exceção em `run` desfaz tudo e chega a quem chamou.
//
// O `jobId` e o `leaseToken` são copiados na entrada, antes do primeiro await. Se o
// objeto `lease` fosse relido depois da espera pela trava, quem chamou poderia tê-lo
// alterado nesse meio-tempo, e a transação travaria um job e validaria outro.
export async function withLease<T>(
	db: Database,
	lease: Lease,
	run: (tx: Transaction, job: LeasedJob, ts: string) => Promise<T>,
): Promise<{ ok: true; value: T } | LeaseLost> {
	const jobId = lease.jobId;
	const leaseToken = wellFormedToken(lease.leaseToken);
	return inReadCommitted(db, async (tx) => {
		const locked = await query(
			tx,
			"select id from jobs where id = $1 for update",
			[jobId],
		);
		if (locked.rowCount === 0) return leaseLost();

		const ts = await readClock(tx);

		const { rows } = await query<{
			organization_id: string;
			execution_id: string;
			node_id: string;
			attempt_count: number;
		}>(
			tx,
			`select organization_id, execution_id, node_id, attempt_count
			from jobs
			where id = $1
				and status = 'running'
				and lease_token::text = $2
				and locked_until > $3::timestamptz`,
			[jobId, leaseToken, ts],
		);
		const row = rows[0];
		if (!row) return leaseLost();

		const job: LeasedJob = {
			organizationId: row.organization_id,
			jobId,
			executionId: row.execution_id,
			nodeId: row.node_id,
			attempt: row.attempt_count,
		};
		return { ok: true, value: await run(tx, job, ts) };
	});
}

// Heartbeat (ENG-J05): sob o fencing, empurra o prazo para o relógio lido + 30 s. Nada
// mais muda: nem o contador, nem o token, nem a tentativa, a etapa ou a execução.
export async function renewLease(
	db: Database,
	lease: Lease,
): Promise<RenewLeaseResult> {
	const result = await withLease(db, lease, async (tx, job, ts) => {
		const renewed = await query<{ locked_until: string }>(
			tx,
			`update jobs
			set locked_until = $2::timestamptz + ${LEASE_INTERVAL}
			where id = $1 and status = 'running'
			returning locked_until::text`,
			[job.jobId, ts],
		);
		return single(renewed, "renovação do lease").locked_until;
	});
	return result.ok ? { ok: true, lockedUntil: result.value } : result;
}
