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

`pnpm db:migrate` compila o pacote e aplica o que falta. Rodar de novo não repete migrations. O `DATABASE_URL` vem do ambiente ou do `.env` da raiz; a variável do ambiente tem prioridade. Há regras para a `DATABASE_URL`:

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

Não use `drizzle-kit push`: ele altera o banco sem deixar migration. Não edite nem apague uma migration já aplicada; crie outra. O `db:check` não lê o SQL: uma edição à mão em tabelas, colunas ou chave primária aparece no `pnpm test:integration`.

### O `db:migrate` recusou o histórico

Antes de aplicar, o `db:migrate` exige que o que está no banco seja o começo do journal.

- **Link simbólico:** a pasta de migrations não pode ser, nem conter, link simbólico ou junção do Windows, em nenhum nível (inclusive `meta/`). A checagem vale na origem e na cópia.
- **Tag do journal inválida:** cada `tag` de `meta/_journal.json` precisa ser um nome simples (letras, números, `_`, `-` e `.`, sem `/`, `\`, `..` nem caminho) e ter um arquivo `<tag>.sql` comum na pasta. Não edite o journal à mão; gere as migrations com o `drizzle-kit`.
- **Hash diferente:** restaure o arquivo da migration aplicada e faça a mudança numa migration nova.
- **Journal fora de ordem ou data diferente:** uma migration mais antiga entrou depois (por exemplo, vinda de outra branch). Apague a que ainda não foi aplicada e gere de novo.
- **Arquivos mudaram durante a execução:** o banco recebeu no máximo a versão validada, que pode não ser mais a dos arquivos. Compare os dois antes de rodar de novo; num banco local descartável, recrie.
- **Banco não confere depois da migração:** algo alterou a tabela de controle durante a execução. Revise o banco antes de continuar.
- **Banco local descartável:** `docker compose down -v` apaga os dados deste projeto e permite migrar do zero.

Duas execuções simultâneas entram em fila: a segunda espera a primeira terminar.

## Uso por outros pacotes

- `@flowops/database`: `createDatabase(url)` devolve `db`, `pool` e `close()`.
- `@flowops/database/testing`: `startTestDatabase()` sobe um PostgreSQL descartável, publicado só em `127.0.0.1` e com senha aleatória, aplica as migrations e devolve `db`, `pool`, `connectionString`, `containerId` e `stop()`. Chame-o uma vez por arquivo de teste. Não funciona com Docker remoto.

Os dois caminhos apontam para `dist/`: rode `pnpm build` antes de importá-los de outro pacote.

A versão do PostgreSQL está em `src/testing/postgres-image.ts`. O `docker-compose.yml` repete a tag; altere os dois juntos.

## Testes de integração

```sh
pnpm test:integration
```

Rodam os arquivos `*.integration.test.ts`, que o `pnpm test` ignora. Não precisam do Compose nem do `.env`.
