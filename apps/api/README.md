# @flowops/api

API HTTP do FlowOps: NestJS com adapter Fastify ([ADR 0003](../../docs/adr/0003-nestjs-com-adapter-fastify.md)). Nesta etapa (1.5b) ela só tem o health check; o banco, as rotas de domínio e a autenticação entram na 2.x e na 3.x.

## Rodar

Na raiz do repositório (o `.env` é opcional; copie `.env.example` para ajustar as variáveis):

```sh
pnpm dev:api
curl http://127.0.0.1:3000/health   # {"status":"ok"}
```

`Ctrl+C` (SIGINT) ou SIGTERM encerram a API de forma limpa, com saída 0. O encerramento por mensagem IPC (usado pelos testes no Windows) só existe com `FLOWOPS_TEST_IPC_SHUTDOWN=1` e com canal IPC.

## Variáveis de ambiente

| Variável    | Padrão        | Valores                                                                      |
| ----------- | ------------- | ---------------------------------------------------------------------------- |
| `NODE_ENV`  | `development` | `development`, `test`, `production`                                          |
| `HOST`      | `127.0.0.1`   | IP (sem colchetes) ou nome de host (RFC 1123); só a máquina local por padrão |
| `PORT`      | `3000`        | 0 a 65535 (0 pede uma porta livre; o log de prontidão informa a efetiva)     |
| `LOG_LEVEL` | `info`        | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`                 |

Uma variável inválida encerra o processo com código 1 e a mensagem cita só o nome dela, nunca o valor. A API ainda não usa o `DATABASE_URL`.

## Comportamento

- `GET /health` devolve `200 {"status":"ok"}` (liveness).
- Todo erro sai como `application/problem+json` (RFC 9457) com `type`, `title`, `status`, `detail`, `requestId` e, quando houver, `errors[]`. Rota inexistente é 404. Erro inesperado é 500 sem stack nem mensagem interna.
- Toda resposta traz o cabeçalho `x-request-id`. Para investigar um 500, procure esse ID no log: a linha `unhandled exception` tem o erro real.
- Os logs são JSON (pino) com `service`, `env`, método, caminho (sem query string), status e duração. Corpo, query string e cabeçalhos nunca entram no log.

Decisões, versões e o teste de encerramento no Windows: [nota técnica 1.5b](../../docs/technical/1.5b-api-e-worker.md).
