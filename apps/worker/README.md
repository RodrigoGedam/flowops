# @flowops/worker

Processo separado que, no futuro, executa os jobs da fila ([ADR 0002](../../docs/adr/0002-fila-de-jobs-no-postgresql.md)). Nesta etapa (1.5b) ele só valida o ambiente, registra que está pronto e fica ativo até receber o pedido de encerramento. Não há fila (2.4b) nem conexão com o banco.

## Rodar

Na raiz do repositório (o `.env` é opcional):

```sh
pnpm dev:worker
```

O worker fica vivo mesmo sem canal IPC: um temporizador ativo, sem `unref()`, segura o processo. `Ctrl+C` (SIGINT) ou SIGTERM chamam o `shutdown()`, que cancela o temporizador, registra o fim e sai com código 0 (com prazo máximo de 10 s).

O encerramento por mensagem IPC (usado pelos testes no Windows) só existe com `FLOWOPS_TEST_IPC_SHUTDOWN=1` e com canal IPC. Sem o opt-in, a mensagem é ignorada.

## Variáveis de ambiente

| Variável    | Padrão        | Valores                                                      |
| ----------- | ------------- | ------------------------------------------------------------ |
| `NODE_ENV`  | `development` | `development`, `test`, `production`                          |
| `LOG_LEVEL` | `info`        | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |

Uma variável inválida encerra o processo com código 1; a mensagem cita só o nome, nunca o valor.

Os logs usam o mesmo logger da API (`@flowops/observability`), com `service: "worker"`. Decisões, versões e o teste de encerramento no Windows: [nota técnica 1.5b](../../docs/technical/1.5b-api-e-worker.md).

## Executor de etapas

`src/executor/` tem o `startStep(request, options?)`, que roda uma etapa do motor numa `worker_thread` nova, com prazo de 10 s (ENG-J12 e J16). O processo **ainda não o usa**: o `main.ts` continua com o laço ocioso, e o loop que captura jobs e chama o executor entra na 2.5c.

- `result`: o primeiro desfecho, que nunca rejeita: o resultado do motor, `step_timeout`, `step_internal_error` ou `canceled` (só depois de `cancel()`).
- `ended`: resolve quando a thread terminou.
- `cancel()`: sem resultado ainda, ele passa a ser `canceled`, e a thread é encerrada; depois de um desfecho, não faz nada.

A thread recebe o ambiente vazio, nenhuma opção de linha de comando e um limite de 128 MB de memória. O que ela escreve em stdout e stderr é descartado e não chega à saída do processo. Os testes rodam as threads do `dist/`: rode `pnpm build` antes de `pnpm test`. Decisões, limitações e tempo medido: [nota técnica 2.5a](../../docs/technical/2.5a-executor-em-worker-thread.md).
