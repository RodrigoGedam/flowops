# ADR 0008 — Convenções do projeto

## Status

Aceito — 27/11/2026

## Contexto

Agentes diferentes e o Rodrigo trabalham no mesmo repositório, que também serve de portfólio e de material de aprendizado. Idioma, histórico, erros, identificadores, logs e versões precisam ser iguais em todas as subetapas ([plano §5, §9 e §11](../../plano%20Flow.txt)).

## Decisão

Conforme o [plano §5](../../plano%20Flow.txt):

| Tema             | Convenção                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Idioma           | Código, nomes e commits em inglês; documentação, ADRs e comentários didáticos em português; README em português, com versão em inglês na 6.1                                                                                                                                                                                                     |
| Commits          | Conventional Commits                                                                                                                                                                                                                                                                                                                             |
| Branches e PRs   | `etapa/<id>-<slug>`; um PR por subetapa, com o ID no título (a partir do bootstrap da 1.1)                                                                                                                                                                                                                                                       |
| Erros da API     | RFC 9457 (`type`, `title`, `status`, `detail`, `errors[]`); erro de grafo aponta o nó ou a conexão e, quando não há nenhum dos dois, usa `pointer` (ENG-E01 na [especificação](../specifications/engine.md#2-validação-na-publicação))                                                                                                           |
| Chaves primárias | UUIDv7                                                                                                                                                                                                                                                                                                                                           |
| Logs             | JSON com pino desde a 1.5. Nos logs de execução, os campos de domínio se limitam a IDs (como `executionId`, `stepId` e `organizationId`, quando existirem) e estados; sem payloads, sem literais de `config` e sem segredos ([plano §4.4 e subetapa 3.5](../../plano%20Flow.txt); [PRD §7](../../PRODUCT.md#7-requisitos-não-funcionais-do-mvp)) |
| Versões          | Node.js 24 LTS (`engines` e `.nvmrc`) e pnpm 12 (`packageManager`), as mesmas no CI                                                                                                                                                                                                                                                              |

## Alternativa descartada

**Tudo em inglês, inclusive documentação e comentários.** Descartada porque documentos e comentários didáticos existem para o aprendizado e a explicação das decisões, inclusive para quem está começando ([plano §9](../../plano%20Flow.txt)). Para os demais itens da tabela, os documentos não registram alternativas.

## Consequências

**Positivas**

- Histórico e PRs rastreáveis até a subetapa.
- Um único formato de erro para a API e a interface.
- Chaves ordenáveis por tempo e logs correlacionáveis.
- Ambiente reproduzível localmente e no CI.

**Negativas**

- Dois idiomas no mesmo arquivo de código (nomes em inglês, comentários em português).
- Um UUIDv7 revela o instante aproximado de criação.
- Versões fixadas exigem atualização deliberada.
- Até haver verificação automática, commits e branches dependem de disciplina e revisão.

## Condição de revisão

Reabrir um item se uma ferramenta adotada for incompatível com ele, se o Node.js 24 se aproximar do fim do suporte, ou se o projeto passar a ter colaboradores que não leem português.
