# @flowops/observability

Logger pino compartilhado pela API e pelo worker. Toda linha é JSON e traz os campos base `service` e `env`.

```ts
import { createLogger } from "@flowops/observability";

const logger = createLogger({ service: "worker", env: "development", level: "info" });
logger.info({ executionId: "..." }, "mensagem");
```

- `redact` troca por `[Redacted]` os cabeçalhos `authorization` e `cookie` (e `set-cookie` da resposta) se um objeto de requisição for registrado por engano.
- O `redact` é a segunda barreira. A primeira é não registrar corpo, query string nem cabeçalhos; veja `apps/api/src/logging.ts`.
- Os campos de domínio nos logs se limitam a IDs e estados ([ADR 0008](../../docs/adr/0008-convencoes.md)).
- O parâmetro `destination` serve aos testes, que leem as linhas registradas.

Decisões e versões: [nota técnica 1.5b](../../docs/technical/1.5b-api-e-worker.md).
