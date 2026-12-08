# @flowops/database

Schema, migrations e conexão com o PostgreSQL, usando Drizzle. As decisões e as limitações estão na [nota técnica 1.4](../../docs/technical/1.4-banco-e-migrations.md).

## Tabelas

O schema fica num único arquivo, `src/schema/tables.ts`. Sete tabelas, todas com `id` UUIDv7 gerado pelo banco e `created_at`:

| Tabela              | Para quê                                                               |
| ------------------- | ---------------------------------------------------------------------- |
| `organizations`     | Organização (mínima; usuários e memberships entram na 3.1).            |
| `workflows`         | Workflow, com o rascunho (`draft_graph` e `draft_layout`) em `text`.   |
| `workflow_versions` | Versão publicada, em `jsonb`, imutável (trigger).                      |
| `executions`        | Execução de uma versão, com o input em `jsonb`.                        |
| `execution_steps`   | Uma etapa por nó e execução, com a saída ou o erro.                    |
| `step_attempts`     | Tentativas de uma etapa (no máximo 4).                                 |
| `jobs`              | Fila de jobs: um por etapa executada, no máximo um ativo por execução. |

As decisões, as invariantes e as limitações estão na [nota técnica 2.3a](../../docs/technical/2.3a-schema-e-constraints.md); as da tabela `jobs` (migration `0003`), na [nota técnica 2.4a](../../docs/technical/2.4a-disparo-transacional.md); as do índice da captura (migration `0004`), na [nota técnica 2.4b](../../docs/technical/2.4b-captura-lease-e-fencing.md); as de `error_field` e `error_path` (migration `0005`), na [nota técnica 2.5b](../../docs/technical/2.5b-persistencia-de-resultados.md). A tabela canária da 1.4 foi removida pela migration `0001`; a `0000` continua no histórico.

## Banco local

Exige Docker ativo. Rode na raiz do repositório:

```sh
cp .env.example .env
docker compose up -d --wait
pnpm db:migrate
```

`pnpm db:migrate` compila o pacote e aplica o que falta. Rodar de novo não repete migrations. Durante a migração, a conexão usa `search_path` igual a `public` (o `pg_catalog` não entra na lista de propósito: o PostgreSQL o consulta primeiro, e uma função de `public` não sombreia as nativas): as tabelas sempre ficam em `public`, mesmo que exista um schema com o nome do papel. O `DATABASE_URL` vem do ambiente ou do `.env` da raiz; a variável do ambiente tem prioridade. Há regras para a `DATABASE_URL`:

- host, porta, usuário e senha vão antes do nome do banco, em `postgres://usuario:senha@host:porta/banco`;
- na query, **só** `sslmode` e `application_name` são aceitos;
- `sslmode` aceita apenas `disable`, `prefer`, `require` e `verify-full`. Para um host que não seja `localhost`, `127.0.0.1` nem `::1`, ele é obrigatório e precisa ser `verify-full`;
- sem espaço literal em nenhuma parte: remova o espaço acidental nas pontas e escreva `%20` para um espaço intencional;
- todo `%` precisa formar um escape válido (`%HH`), e os nomes dos parâmetros da query não podem ser codificados;
- o usuário é obrigatório, e a porta, se escrita, fica entre 1 e 65535 (omitida, vale 5432);
- sem socket Unix (inclusive um host entre colchetes que decodifica para um caminho);
- sem variáveis `PG*` no ambiente (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGOPTIONS`, `PGSSLMODE`, `PGAPPNAME`, `PGPASSFILE`, `PGPASS_NO_DEESCAPE` e as demais que o driver lê): o `pg` as usaria para completar ou alterar a conexão, então o `db:migrate` e o `createDatabase` recusam a conexão e citam só os nomes. Remova a variável ou escreva o valor na URL. A lista está em `src/client.ts`.

O `createDatabase` não entrega o texto da URL ao driver: ele monta host, porta, usuário, senha, banco e `application_name` a partir da URL conferida, e o `ssl` do `sslmode`. Sem `sslmode` (só host local), não há TLS. `disable` desliga o TLS. `prefer`, `require` e `verify-full` usam TLS **com** verificação do certificado e do nome do servidor, mesmo com `NODE_TLS_REJECT_UNAUTHORIZED=0` no ambiente; `prefer` e `require` (só em host local) não voltam para texto puro nem aceitam certificado inválido, ao contrário do significado deles na libpq. Sem senha na URL, o driver não consulta o arquivo pgpass (`~/.pgpass` ou `%APPDATA%/postgresql/pgpass.conf`).

Numa falha, o comando mostra a etapa e, se houver, o código (um SQLSTATE de uma lista fixa em `src/errors.ts` ou um erro de rede conhecido; o restante aparece como `desconhecido`), sem o texto do driver nem do servidor. Para um erro de SQL, veja `docker compose logs postgres`.

A senha em `docker-compose.yml` e em `.env.example` é fictícia e vale só para o banco local e o do CI. A porta é publicada só em `127.0.0.1`.

`docker compose -p <projeto> down` para o banco e mantém os dados. `docker compose -p <projeto> down -v` também apaga o volume do projeto, com **todos** os bancos que estão nele. Use o mesmo `-p` com que o projeto foi iniciado; `docker compose ls` mostra os nomes.

### Porta 5432 ocupada

No `.env`, mude as duas linhas juntas, porque a URL não é montada a partir de `POSTGRES_PORT`:

```sh
POSTGRES_PORT=5433
DATABASE_URL=postgres://flowops:flowops_dev_password@127.0.0.1:5433/flowops
```

Depois rode `docker compose up -d --wait` outra vez. Uma `DATABASE_URL` ou `POSTGRES_PORT` já exportada no terminal vence o `.env`.

## Mudar o schema

1. Edite `src/schema/tables.ts`. Toda FK, única, `CHECK` e índice tem nome explícito, com no máximo 63 bytes (`<tabela>_<papel>_<tipo>`, com `fk`, `key`, `check` ou `idx` no fim).
2. Gere a migration com um nome descritivo: `pnpm --filter @flowops/database exec drizzle-kit generate --name=<nome>`. Se o gerador perguntar se uma tabela foi criada ou renomeada, ele exige um terminal; no CI, o `db:check` não faz essa pergunta, porque compara com o snapshot já gerado.
3. Revise o SQL em `migrations/`.
4. Adicione tudo ao índice (`git add`) e rode `pnpm db:check`.

### Migration SQL própria

O que o schema do Drizzle não descreve vai numa migration escrita à mão: hoje, a FK de `reprocessed_from` (com `ON DELETE SET NULL (reprocessed_from)`), a função e os triggers que tornam a versão imutável. Gere o arquivo vazio com `pnpm --filter @flowops/database exec drizzle-kit generate --custom --name=<nome>` e escreva o SQL nele. Depois, acrescente o objeto à lista explícita de `src/schema-catalog.integration.test.ts`: sem isso o teste de catálogo reprova, por haver um objeto fora do schema.

Não use `drizzle-kit push`: ele altera o banco sem deixar migration. Não edite nem apague uma migration já aplicada; crie outra. O `db:check` não lê o SQL. O `pnpm test:integration` compara o banco migrado com o schema: colunas, chave primária, únicas, FKs (com as ações de `ON DELETE`), `CHECK` e índices. Uma edição à mão em qualquer um deles reprova o teste.

Nos testes, não limpe o banco com `TRUNCATE`: use `begin` e `rollback`, ou um banco novo. O trigger da versão imutável recusa o `TRUNCATE ... CASCADE` de `workflows` e de `workflow_versions`.

### O `db:migrate` falha com `42P01` e a canária está no schema do papel

- **Sintoma:** `Falha ao aplicar as migrations (etapa: aplicação, código: 42P01)` num banco que aplicou só a `0000`.
- **Causa:** a `0000` criou `database_canary` sem schema, antes de o `db:migrate` fixar o `search_path`. Se o banco tinha um schema com o nome do papel (por exemplo, `flowops`), a tabela foi para ele, e a `0001` procura `public.database_canary` ao removê-la. A falha não deixa mudança parcial: todas as migrations pendentes rodam numa transação, então nada da `0001` fica no banco e o histórico segue com 1 registro.
- **Saída:** no banco da `DATABASE_URL`, mova a tabela com `ALTER TABLE <schema>.database_canary SET SCHEMA public;` e rode `pnpm db:migrate` de novo. Nenhum dado se perde. Não edite a `0000`.
- **Quem é afetado:** só um banco que aplicou a `0000` com um schema do papel. Um banco novo, ou um que já aplicou a `0001`, não é.

### O `db:migrate` recusou o histórico

Antes de aplicar, o `db:migrate` exige que o que está no banco seja o começo do journal.

- **Link simbólico:** a pasta de migrations não pode ser, nem conter, link simbólico ou junção do Windows, em nenhum nível (inclusive `meta/`). A checagem vale na origem e na cópia.
- **Tag do journal inválida:** cada `tag` de `meta/_journal.json` precisa ser um nome simples (letras, números, `_`, `-` e `.`, sem `/`, `\`, `..` nem caminho) e ter um arquivo `<tag>.sql` comum na pasta. Não edite o journal à mão; gere as migrations com o `drizzle-kit`.
- **Hash diferente:** restaure o arquivo da migration aplicada e faça a mudança numa migration nova.
- **Journal fora de ordem ou data diferente:** uma migration mais antiga entrou depois (por exemplo, vinda de outra branch). Apague a que ainda não foi aplicada e gere de novo.
- **Arquivos mudaram durante a execução:** o banco recebeu no máximo a versão validada, que pode não ser mais a dos arquivos. Compare os dois antes de rodar de novo; num banco local descartável, recrie.
- **Banco não confere depois da migração:** algo alterou a tabela de controle durante a execução. Revise o banco antes de continuar.
- **Volume local inteiro descartável:** `docker compose -p <projeto> down -v` apaga **todos** os bancos do volume do projeto e permite migrar do zero. Não use se algum deles precisar ser mantido.

Duas execuções simultâneas entram em fila: a segunda espera a primeira terminar.

## Uso por outros pacotes

- `@flowops/database`: `createDatabase(url)` devolve `db`, `pool` e `close()`. Toda conexão do pool recebe, ao ser aberta, um listener de `error` silencioso: uma queda com a conexão emprestada não derruba o processo, e a consulta rejeita.
- `@flowops/database/operations`: publicação, arquivamento, disparo e seed (abaixo).
- `@flowops/database/queue`: captura, heartbeat e gravação do resultado da etapa (abaixo).
- `@flowops/database/testing`: `startTestDatabase()` sobe um PostgreSQL descartável, publicado só em `127.0.0.1` e com senha aleatória, aplica as migrations e devolve `db`, `pool`, `connectionString`, `containerId` e `stop()`. Chame-o uma vez por arquivo de teste. Não funciona com Docker remoto.

Os quatro caminhos apontam para `dist/`: rode `pnpm build` antes de importá-los de outro pacote.

A versão do PostgreSQL está em `src/testing/postgres-image.ts`. O `docker-compose.yml` repete a tag; altere os dois juntos.

## Operações e seed

O subcaminho `@flowops/database/operations` exporta as operações de banco do workflow. Todas recebem o `db` do `createDatabase` e abrem a própria transação em `READ COMMITTED` explícito. A publicação, o arquivamento e o disparo começam pela trava na linha do workflow, filtrada pela organização (ENG-P15 e P21): `SELECT ... FOR UPDATE` na publicação e no arquivamento, e `SELECT ... FOR SHARE` no disparo. O seed não começa pela trava: primeiro faz dois `INSERT ... ON CONFLICT DO NOTHING`, da organização e do workflow; depois trava o workflow com `FOR UPDATE`, filtrado pela organização, e só então lê se já há versão e, se não houver, publica. As decisões estão nas notas técnicas [2.3b](../../docs/technical/2.3b-publicacao-e-arquivamento.md) e [2.4a](../../docs/technical/2.4a-disparo-transacional.md).

| Função            | Entrada, além do `db`                                             | Sucesso                                |
| ----------------- | ----------------------------------------------------------------- | -------------------------------------- |
| `publishGraph`    | `organizationId`, `workflowId`, `graph` e `faultInjectionEnabled` | `{ ok: true, versionId, number }`      |
| `publishDraft`    | `organizationId`, `workflowId` e `faultInjectionEnabled`          | `{ ok: true, versionId, number }`      |
| `archiveWorkflow` | `organizationId` e `workflowId`                                   | `{ ok: true, archivedAt }`             |
| `triggerWorkflow` | `organizationId`, `workflowId`, `input` e `faultInjectionEnabled` | `{ ok: true, executionId, versionId }` |

- O `graph` do `publishGraph` é o `JsonNode` do leitor do motor. Rode `readJson` antes, em modo `document` e com limite de 38 níveis.
- O `input` do `triggerWorkflow` também é o `JsonNode` do leitor, rodado antes em modo `document` e com limite de 32 níveis (ENG-P14).
- `faultInjectionEnabled` não tem padrão: quem chama lê o ambiente (ENG-F01).
- Na publicação e no arquivamento, uma recusa esperada volta como valor (`ok: false`), com `code` igual a `workflow_not_found`, `workflow_archived`, `graph_unreadable` (só no `publishDraft`, com o `error` do leitor) ou `graph_invalid` (com os `errors` da validação). Nenhuma recusa grava algo.
- Falha do banco é exceção. O erro do Drizzle traz a consulta e os parâmetros, inclusive o grafo: registre só o `safeErrorCode(error)`.
- Cada operação pega a própria conexão do pool e a devolve sempre; depois de uma exceção, a conexão é descartada. O primeiro erro é o que chega a quem chamou, e um `COMMIT` que o banco transforma em `ROLLBACK` vira exceção, nunca sucesso.
- Arquivar de novo é sucesso e devolve a data original. Não há operação para desarquivar.
- O `triggerWorkflow` grava, numa transação só, a execução `queued` da versão publicada mais recente, uma etapa `queued` por nó e o job do gatilho (ENG-J02). As recusas seguem a ordem da ENG-P12: `workflow_not_found`, `workflow_archived`, `workflow_not_published`, `fault_injection_disabled` (com os `nodeIds`, na ordem do grafo), `input_too_large` e `input_invalid` (com os `errors`). O input é gravado sempre como valor JSON, inclusive o `null`.
- A tabela `jobs` aceita no máximo um job `queued` ou `running` por execução: o `recordStepResult`, que cria o sucessor, conclui o job atual antes, na mesma transação.

`seedLocalData(db)` cria uma organização e um workflow fictícios, com os IDs fixos `SEED_ORGANIZATION_ID` e `SEED_WORKFLOW_ID`, e publica o G1 como versão 1. Rodar de novo, inclusive ao mesmo tempo, não duplica nada e não desfaz uma edição local do rascunho. Se a publicação for recusada (workflow do seed arquivado e sem versão), lança `ProjectError` e não grava nada. O comando que chama o seed é da 2.6b.

## Fila de jobs

O subcaminho `@flowops/database/queue` exporta as operações do worker sobre a fila (ENG-J03 a J11, J13, J14 e J17). As três recebem o `db` do `createDatabase` e abrem a própria transação em `READ COMMITTED` explícito. A fila é global: um worker atende todas as organizações, e cada gravação filtra pela organização do job. As decisões estão nas notas técnicas [2.4b](../../docs/technical/2.4b-captura-lease-e-fencing.md) e [2.5b](../../docs/technical/2.5b-persistencia-de-resultados.md).

| Função             | Entrada, além do `db`                              | Resultado                                                                                                                                                                                   |
| ------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `captureJob`       | nenhuma                                            | `{ kind: "captured", job }`, `{ kind: "exhausted", organizationId, jobId, executionId, nodeId }` ou `{ kind: "empty" }`                                                                     |
| `renewLease`       | `lease`: `jobId` e `leaseToken`                    | `{ ok: true, lockedUntil }` ou `{ ok: false, code: "lease_lost" }`                                                                                                                          |
| `recordStepResult` | `lease`, `result` e `options` (`random`, opcional) | `{ ok: true, outcome: "advanced", nextNodeId }`, `{ ok: true, outcome: "completed" }`, `{ ok: true, outcome: "retry_scheduled", runAt }`, `{ ok: true, outcome: "failed" }` ou `lease_lost` |

- A captura trava o primeiro job capturável com `FOR UPDATE SKIP LOCKED`, em ordem de `run_at, id` (índice `jobs_capture_idx`), e começa uma tentativa com um lease de 30 s. O `job` capturado tem `organizationId`, `jobId`, `executionId`, `stepId`, `nodeId`, `attempt`, `leaseToken` e `lockedUntil`. Guarde `jobId` e `leaseToken`: eles são o `lease` das gravações seguintes.
- Se o lease da 4ª tentativa venceu, a própria captura aplica a falha terminal (`exhausted`), sem nova tentativa.
- `lockedUntil` é texto, com os microssegundos do banco, e só informativo: quem decide se o lease vale é o banco.
- O `renewLease` é o heartbeat: trava o job, lê o relógio num comando seguinte e só grava se o job estiver `running`, com o mesmo token e o prazo ainda no futuro. Senão, responde `lease_lost` e não grava nada; o worker abandona o resultado (ENG-J05).
- O `recordStepResult` grava o resultado da etapa sob o mesmo fencing. O `result` é o `ExecuteStepResult` do motor, `{ status: "failed", code: "step_timeout" }` ou `{ status: "failed", code: "step_internal_error" }`; ele é copiado na entrada, e alterá-lo depois não muda o que é gravado. Sucesso: conclui a tentativa, o job e a etapa, pula o ramo não escolhido de uma condição e cria o job do sucessor (`advanced`) ou termina a execução (`completed`). Falha com retentativa: o mesmo job volta à fila, com `runAt = ts + espera` do `decideRetry` (`retry_scheduled`). Falha sem retentativa ou na 4ª tentativa: etapa e execução `failed` (`failed`); o `transform_path_missing` grava o campo e o caminho em `error_field` e `error_path`. O `random` só existe para testes; o padrão é `Math.random`.
- `canceled`, saída ausente, condição sem `result` booleano, sorteio fora de [0, 1), estado inconsistente (por exemplo, um grafo inválido gravado direto no banco) e falha do banco são exceção, e nada é gravado. Depois de uma queda durante o `COMMIT`, repetir a chamada é seguro: se a gravação valeu, a resposta é `lease_lost`.
- Um `leaseToken` fora do formato UUID em minúsculas responde `lease_lost` sem ir ao banco.
- O `withLease`, por onde passa toda gravação em nome de um worker, e o `failStepTerminally` são internos ao pacote.

## Testes de integração

```sh
pnpm test:integration
```

Rodam os arquivos `*.integration.test.ts`, que o `pnpm test` ignora. Não precisam do Compose nem do `.env`.
