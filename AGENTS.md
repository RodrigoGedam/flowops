# AGENTS.md — FlowOps

Instruções comuns a todos os agentes. O Claude Code as importa pelo [`CLAUDE.md`](CLAUDE.md).

## Propósito

FlowOps é uma plataforma multi-tenant de automação de workflows, com motor de execução próprio.
É um projeto de portfólio e aprendizado: o Rodrigo decide e aprova; os agentes colaboram e explicam como mentores.

## Documentos

| Documento                                                          | Para quê                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------- |
| [`plano Flow.txt`](plano%20Flow.txt)                               | Decisões, subetapas, roteamento (§10) e fluxo de trabalho (§11) |
| [`PRODUCT.md`](PRODUCT.md)                                         | PRD: escopo, exemplos esperados e não objetivos                 |
| [`docs/specifications/engine.md`](docs/specifications/engine.md)   | Regras `ENG-*` do motor                                         |
| [`docs/specifications/backlog.md`](docs/specifications/backlog.md) | Subetapas, aceites e matriz de rastreabilidade                  |
| [`docs/work-orders/`](docs/work-orders/)                           | Ordem de trabalho de cada subetapa                              |
| [`docs/adr/`](docs/adr/README.md)                                  | Decisões de arquitetura                                         |
| [`docs/architecture/c4.md`](docs/architecture/c4.md)               | Diagramas C4                                                    |
| [`docs/technical/`](docs/technical/README.md)                      | Decisões e verificações de cada implementação                   |
| [`docs/progress.md`](docs/progress.md)                             | Estado real e handoff                                           |

Em conflito entre documentos, não escolha sozinho: pergunte ao tech lead ou ao Rodrigo. Decisões aprovadas não são reabertas sem pedido.

## Antes de começar

1. Leia o último handoff em `docs/progress.md` e a ordem de trabalho da subetapa.
2. Quando houver Git, confira `git status`, a branch e `git log`, e compare com o handoff. Divergiu: investigue e registre.
3. Preserve alterações existentes que não são suas.

## Regras de trabalho

- Uma subetapa por vez, só com a ordem de trabalho aprovada pelo Rodrigo.
- Use a branch `etapa/<id>-<slug>`. Quando autorizado, abra um PR por subetapa, com o ID no título.
- Cada arquivo tem um único dono por vez. Edite só os arquivos da sua ordem; precisando de outro, pergunte.
- Na etapa 0 não há Git: um agente por vez, direto na pasta. A 1.1 segue o bootstrap da ordem dela, sem worktree.
- A partir da 1.2, cada worker trabalha no próprio worktree, na branch da subetapa ([plano §10.1 e §11](plano%20Flow.txt)).
- **Nada de push, merge, deploy, criação de recurso remoto ou operação destrutiva sem autorização explícita do Rodrigo.** Autorização para uma ação não vale para a próxima.
- Só dados fictícios. Nenhum segredo, token, senha, chave ou dado pessoal em código, testes, logs ou documentos.
- Commits pequenos e verdes. "Verde" = passam todas as verificações que já existem na subetapa.
- Perto do limite de uso, pare em estado verde e registre o handoff.

## Convenções

Fontes: [plano §9](plano%20Flow.txt) e [ADR 0008](docs/adr/0008-convencoes.md).

- Código, nomes e commits em inglês; documentação, ADRs e comentários didáticos em português.
- Use Conventional Commits em inglês, como `chore: add pnpm workspace and pin tool versions`.
- Comentários didáticos, para júnior, nos pontos importantes (regra de negócio, invariante, concorrência, segurança, decisão não óbvia, algoritmo): curtos, dizem o que o trecho faz e por quê. Comentário desatualizado é defeito.
- Subetapa que altera código entrega `docs/technical/<id>-<slug>.md`, para plenos e sêniores, listado em `docs/technical/README.md`.
- Formatação por `.editorconfig` e Prettier: tab com largura 4, LF, UTF-8, newline final; YAML com 4 espaços.
- API: erros em RFC 9457; chaves UUIDv7; logs com IDs e estados, nunca payloads.
- Dependência nova exige justificativa e consulta à documentação oficial; decisão arquitetural vira ADR.

## Comandos de prova

Rode na raiz do projeto. No Windows, use o Git Bash para a higiene e a formatação. As verificações futuras entram nas subetapas indicadas. Banco local, migrations e integração exigem Docker ativo; o preparo do `.env` está no [README do pacote](packages/database/README.md).

| Verificação            | Comando                          | Passa a existir |
| ---------------------- | -------------------------------- | --------------- |
| Instalação             | `pnpm install --frozen-lockfile` | 1.1             |
| Formatação             | `pnpm format:check [arquivos]`   | 1.1             |
| Lint                   | `pnpm lint`                      | 1.2             |
| Tipos                  | `pnpm typecheck`                 | 1.2             |
| Testes                 | `pnpm test`                      | 1.2             |
| Build                  | `pnpm build`                     | 1.2             |
| CI                     | `gh pr checks`                   | 1.3             |
| Banco local            | `docker compose up -d`           | 1.4             |
| Migrations             | `pnpm db:migrate`                | 1.4             |
| Revisão das migrations | `pnpm db:check`                  | 1.4             |
| Integração             | `pnpm test:integration`          | 1.4             |
| API local              | `pnpm dev:api`                   | 1.5b            |
| Worker local           | `pnpm dev:worker`                | 1.5b            |
| E2E                    | `pnpm test:e2e` (futuro)         | 4.4             |

## Higiene do Git

- Configure o endereço `noreply` aprovado só neste repositório. Nunca imprima endereços de e-mail.
- Antes de cada commit, após `git add`, rode `bash scripts/check-hygiene.sh` com `index`, `identity` e `message <arquivo>`, nesta ordem. Só prossiga se os três saírem com 0.
- Faça o commit com `git commit -F <arquivo>`, usando o mesmo arquivo conferido e o mesmo ambiente, sem `--author` nem variáveis `GIT_*` de autoria.
- Após cada commit e antes de qualquer push autorizado, rode o subcomando `history`. Pare se o código for diferente de 0.
- Rode `pnpm format:check` para conferir todos os arquivos do índice ou passe caminhos explícitos. Adicione todas as alterações ao índice antes de rodar a formatação.

## Definition of Done

A lista completa está no [plano §9](plano%20Flow.txt). Resumo:

- Aceite da subetapa atendido, com testes e resultados reais registrados.
- Autorização e validação contempladas; sem segredo, dado sensível ou regressão escondida.
- Verificações existentes passando, sem silenciar lint, tipos ou testes.
- Documento técnico, comentários didáticos e ADRs atualizados quando couber.
- Revisão independente pelo outro provedor.
- Handoff atualizado, com modelo e esforço pedidos e observados.
- O Rodrigo consegue explicar a solução e os trade-offs.
- Alteração em branch ou PR revisável.

## Handoff em `docs/progress.md`

- Ao fim de cada sessão ou tarefa, atualize a seção `## <id> — <título>`.
- Use todos os campos do [modelo do plano §12](plano%20Flow.txt).
- Estado: `planejado`, `em andamento`, `bloqueado` ou `concluído e validado`. Só use o último depois da validação e da aprovação.
- Registre comandos executados e seus resultados reais; diga o que não foi executado.
- Informe o último commit verde e a próxima ação. A retomada parte do handoff e do `git log`, não da memória da sessão.

## Revisão

- O revisor não edita os arquivos revisados.
- Cada achado traz severidade, arquivo e linha, cenário de falha e sugestão.
- Correções voltam ao mesmo worker, em até 2 rodadas; depois, o Rodrigo decide.

## Não faça

- Não implemente fora do escopo da ordem nem antecipe subetapas.
- Não edite o plano, o PRD, o `engine.md` ou os ADRs sem a ordem pedir.
- Não rode push, merge, deploy, `git reset --hard`, `git clean` ou apague arquivos sem autorização.
- Não crie scaffolding vazio, abstração sem necessidade ou dependência sem justificativa.
- Não execute código fornecido por usuário nem faça cobrança ou integração real.
- Não invente testes, métricas ou resultados; separe fato, hipótese e sugestão.

## Específico do Codex

- Este arquivo é a sua fonte de instruções do projeto.
- Papel padrão: revisão independente, testes, segurança e arquitetura; pode ser o worker quando a ordem disser.
- Em subetapas do motor com o Codex como worker, `packages/workflow-engine` é só seu até a subetapa terminar.
- No Orca em Windows, se o sandbox não achar o comando `orca`, repita-o com permissão elevada; isso vale só para o `orca`.
