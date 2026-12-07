// Consulta da captura (engine.md, seção 6, e ENG-J03). Fica num arquivo próprio para
// que o teste do índice faça o EXPLAIN exatamente do texto que a captura executa.
//
// - Capturável: job `queued` com `run_at` vencido, ou `running` com o lease vencido
//   (`locked_until <= clock_timestamp()`).
// - `ORDER BY run_at, id`: o job que espera há mais tempo sai primeiro; o `id` desempata.
//   O índice `jobs_capture_idx` entrega essa ordem pronta, sem ordenar a fila.
// - Os estados são literais, e não parâmetros: só assim o planejador prova que a
//   consulta cabe no predicado do índice parcial (`status in ('queued', 'running')`).
// - `FOR UPDATE SKIP LOCKED`: uma linha travada por outro worker é pulada, e a
//   consulta segue para a próxima. Dois workers não esperam um pelo outro nem pegam o
//   mesmo job (ENG-J03). Sem o SKIP LOCKED, o segundo ficaria parado até o primeiro
//   confirmar.
// - As colunas vêm da versão travada da linha: em READ COMMITTED, se outra transação
//   mudou o job antes da trava, o PostgreSQL relê a linha e confere o WHERE de novo.
//
// O `clock_timestamp()` daqui só decide quem é capturável. O relógio que a captura
// grava é lido num comando seguinte, depois da trava.
export const CAPTURE_QUERY = `select id, organization_id, execution_id, node_id, status, attempt_count
from jobs
where (status = 'queued' and run_at <= clock_timestamp())
	or (status = 'running' and locked_until <= clock_timestamp())
order by run_at, id
for update skip locked
limit 1`;
