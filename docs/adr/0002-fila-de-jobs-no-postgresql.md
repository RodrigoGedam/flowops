# ADR 0002 — Fila de jobs no PostgreSQL

## Status

Aceito — 27/11/2026

## Contexto

Uma execução aceita não pode se perder entre a gravação no banco e o enfileiramento, e workers independentes disputam o trabalho, podem pausar ou morrer no meio de uma etapa ([plano §4.4, §6 e §8](../../plano%20Flow.txt); [PRD §7](../../PRODUCT.md#7-requisitos-não-funcionais-do-mvp)).

## Decisão

Implementar a fila no próprio PostgreSQL, sem biblioteca de fila ([regras de jobs](../specifications/engine.md#6-jobs)):

- captura com `FOR UPDATE SKIP LOCKED` (ENG-J03, ENG-J04);
- um job por etapa executada, único por (execução, nó); retentativas reutilizam o job (ENG-J01, ENG-J08);
- execução, etapas e primeiro job na mesma transação (ENG-J02); resultado, estados e job sucessor também (ENG-J07);
- lease de 30 s, `lease_token` novo a cada captura e heartbeat (ENG-J04, ENG-J05);
- fencing (ENG-J06; [plano §4.4](../../plano%20Flow.txt)): **heartbeat, conclusão, retentativa e falha** só têm efeito se, numa transação que trava a linha do job (`SELECT ... FOR UPDATE`), as três condições valerem sob essa trava; senão, nada é gravado (ENG-J17):
    1.  o job está `running`;
    2.  o `lease_token` é o mesmo da captura;
    3.  `locked_until` é estritamente maior que `clock_timestamp()`, lido **depois** da trava (`now()` não serve, porque é o horário de início da transação);
- cada etapa roda em um `worker_thread`; o loop principal cuida de heartbeat, timeout de 10 s e gravação (ENG-J12, ENG-J16).

Retentativas, backoff e retomada seguem ENG-J09 a ENG-J11, ENG-J13 e ENG-J14.

## Alternativa descartada

**Redis + BullMQ.** Banco e fila separados criam uma janela entre gravar e enfileirar, que exigiria outbox ou reconciliação, além de mais um serviço para operar. Fica como a expansão opcional 5.10, que substitui esta fila: as duas nunca operam juntas ([plano §4.4, §5 e §10.4](../../plano%20Flow.txt)). Uma biblioteca de fila sobre o PostgreSQL (pg-boss) também fica fora ([plano §5](../../plano%20Flow.txt)).

## Consequências

**Positivas**

- Não há janela entre banco e fila.
- O MVP depende de um único serviço de dados.
- A "dead-letter queue" é a consulta de execuções `failed`.
- Concorrência, leases e recuperação ficam explícitos e testáveis com PostgreSQL real.

**Negativas**

- Captura, lease, heartbeat, fencing e retry são código próprio, com risco de erro de concorrência (testes da subetapa 3.3).
- A entrega é pelo menos uma vez: a etapa precisa ser idempotente (ENG-J15) e não há promessa de exactly-once.
- A fila usa polling: o worker precisa ficar sempre ligado, sem serverless que hiberna ([plano §5](../../plano%20Flow.txt)).
- Fila e dados disputam o mesmo banco.
- A thread separada acrescenta troca de mensagens e custo por etapa.

## Condição de revisão

Reabrir ao iniciar a expansão 5.10 (com ADR próprio), se medições com método e baseline ([plano §9](../../plano%20Flow.txt)) mostrarem que a fila no PostgreSQL não atende, ou se os testes de concorrência não sustentarem a garantia de fencing.
