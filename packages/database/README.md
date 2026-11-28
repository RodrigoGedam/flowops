# @flowops/database

Schema, migrations e conexão com o PostgreSQL, usando Drizzle. As decisões e as limitações estão na [nota técnica 1.4](../../docs/technical/1.4-banco-e-migrations.md).

## Tabela canária

`database_canary` existe só para provar o fluxo schema → migration → banco e o `uuidv7()`. **Remova-a na subetapa 2.3a**, quando entrar o schema real: apague a definição em `src/schema.ts`, gere a migration de remoção, ajuste o teste de integração e esta seção. A migration `0000` continua no histórico.

## Banco local

Exige Docker ativo. Rode na raiz do repositório:

```sh
cp .env.example .env
docker compose up -d --wait
pnpm db:migrate
```

`pnpm db:migrate` compila o pacote e aplica o que falta. Rodar de novo não repete migrations. O `DATABASE_URL` vem do ambiente ou do `.env` da raiz; a variável do ambiente tem prioridade.

A senha em `docker-compose.yml` e em `.env.example` é fictícia e vale só para o banco local e o do CI. A porta é publicada só em `127.0.0.1`.

`docker compose down` para o banco e mantém os dados. `docker compose down -v` também apaga o volume deste projeto.

### Porta 5432 ocupada

No `.env`, mude as duas linhas juntas, porque a URL não é montada a partir de `POSTGRES_PORT`:

```sh
POSTGRES_PORT=5433
DATABASE_URL=postgres://flowops:flowops_dev_password@127.0.0.1:5433/flowops
```

Depois rode `docker compose up -d --wait` outra vez. Uma `DATABASE_URL` ou `POSTGRES_PORT` já exportada no terminal vence o `.env`.

## Mudar o schema

1. Edite `src/schema.ts`.
2. Gere a migration com um nome descritivo: `pnpm --filter @flowops/database exec drizzle-kit generate --name=<nome>`.
3. Revise o SQL em `migrations/`.
4. Adicione tudo ao índice (`git add`) e rode `pnpm db:check`.

Não use `drizzle-kit push`: ele altera o banco sem deixar migration. Não edite nem apague uma migration já aplicada; crie outra. O `db:check` **não** detecta SQL editado à mão.

## Uso por outros pacotes

- `@flowops/database`: `createDatabase(url)` devolve `db`, `pool` e `close()`.
- `@flowops/database/testing`: `startTestDatabase()` sobe um PostgreSQL descartável, aplica as migrations e devolve `db`, `pool`, `connectionString` e `stop()`. Chame-o uma vez por arquivo de teste.

Os dois caminhos apontam para `dist/`: rode `pnpm build` antes de importá-los de outro pacote.

A versão do PostgreSQL está em `src/testing/postgres-image.ts`. O `docker-compose.yml` repete a tag; altere os dois juntos.

## Testes de integração

```sh
pnpm test:integration
```

Rodam os arquivos `*.integration.test.ts`, que o `pnpm test` ignora. Não precisam do Compose nem do `.env`.
