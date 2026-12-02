# FlowOps

Plataforma multi-tenant de automação de workflows, com motor de execução próprio. O projeto serve como portfólio e ambiente de aprendizado. Consulte o [PRD](PRODUCT.md) para conhecer o escopo do MVP.

## Ambiente local

Use Node.js 24 LTS (versão exata em [`.nvmrc`](.nvmrc)), pnpm 12.21.0, Git e o Docker (para o banco). No Windows, use o Git Bash para os comandos de higiene e para a checagem completa de formatação.

Instale as extensões EditorConfig e Prettier no editor. Ative a formatação ao salvar com a versão de Prettier instalada pelo projeto. Adicione suas alterações ao índice antes de usar `pnpm format:check` ou `pnpm format`. Para conferir um único arquivo do índice, use, por exemplo, `pnpm format:check README.md`.

Use apenas dados fictícios em exemplos, testes e demonstrações. Consulte o [índice técnico](docs/technical/README.md) para conhecer a estrutura e as verificações do projeto.

## Setup a partir de um checkout limpo

Rode na raiz do repositório.

1. Instale as dependências e confira a formatação:

    ```sh
    pnpm install --frozen-lockfile
    bash scripts/check-hygiene.sh index
    pnpm format:check
    ```

2. Crie o `.env` (valores fictícios de desenvolvimento) e suba o banco. Exige o Docker ativo:

    ```sh
    cp .env.example .env
    docker compose -p flowops up -d --wait
    pnpm db:migrate
    ```

    O `-p flowops` dá nome ao projeto Compose: use o mesmo nome na subida e na limpeza (passo 6), e outro nome para um banco isolado (por exemplo, `-p flowops-proof`). Detalhes do banco, como a porta 5432 ocupada: [README do pacote](packages/database/README.md).

3. Rode as verificações. Os testes de processo da API e do worker executam o JavaScript compilado, então o `pnpm typecheck` (ou o `pnpm build`) vem antes do `pnpm test`:

    ```sh
    pnpm lint
    pnpm typecheck
    pnpm test
    pnpm build
    pnpm db:check
    bash scripts/check-hygiene-test.sh
    pnpm test:integration
    ```

    O `pnpm test:integration` usa o Docker (contêineres descartáveis do Testcontainers).

4. Suba a API, em um terminal:

    ```sh
    pnpm dev:api
    ```

    Em outro terminal, confira o health check:

    ```sh
    curl http://127.0.0.1:3000/health
    # {"status":"ok"}
    ```

    A API escuta só em `127.0.0.1:3000` por padrão (`HOST` e `PORT` no `.env`). `Ctrl+C` encerra com saída 0. Detalhes: [`apps/api`](apps/api/README.md).

5. Suba o worker, em outro terminal. Ele registra `worker ready` e fica ativo até o `Ctrl+C`:

    ```sh
    pnpm dev:worker
    ```

    Detalhes: [`apps/worker`](apps/worker/README.md).

6. Ao terminar, pare o banco com o mesmo nome de projeto: `docker compose -p flowops down` (mantém os dados) ou `docker compose -p flowops down -v` (também apaga o volume deste projeto).

Nesta etapa a API e o worker ainda não usam o banco. Os logs são JSON, com `service` e `env`.
