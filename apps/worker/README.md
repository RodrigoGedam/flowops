# @flowops/worker

Processo separado que, no futuro, executa os jobs da fila ([ADR 0002](../../docs/adr/0002-fila-de-jobs-no-postgresql.md)). Nesta etapa (1.5b) ele só valida o ambiente, registra que está pronto e fica ativo até receber o pedido de encerramento. Não há fila (2.4b) nem conexão com o banco.

## Rodar

Na raiz do repositório (o `.env` é opcional):

```sh
pnpm dev:worker
```

O worker fica vivo mesmo sem canal IPC: um temporizador ativo, sem `unref()`, segura o processo. `Ctrl+C` (SIGINT) ou SIGTERM chamam o `shutdown()`, que cancela o temporizador, registra o fim e sai com código 0 (com prazo máximo de 10 s).

## Variáveis de ambiente

| Variável    | Padrão        | Valores                                                      |
| ----------- | ------------- | ------------------------------------------------------------ |
| `NODE_ENV`  | `development` | `development`, `test`, `production`                          |
| `LOG_LEVEL` | `info`        | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |

Uma variável inválida encerra o processo com código 1; a mensagem cita só o nome, nunca o valor.

Os logs usam o mesmo logger da API (`@flowops/observability`), com `service: "worker"`. Decisões, versões e o teste de encerramento no Windows: [nota técnica 1.5b](../../docs/technical/1.5b-api-e-worker.md).
