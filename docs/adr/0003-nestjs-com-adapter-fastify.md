# ADR 0003 — Backend em NestJS com adapter Fastify

## Status

Aceito — 27/11/2026

## Contexto

O backend é um monólito modular, com API e workers executáveis em separado, módulos de domínio e contratos explícitos ([plano §5 e §6](../../plano%20Flow.txt)). A API também precisa limitar o corpo bruto antes da rota e ler o JSON externo com leitor próprio (ENG-P13 e ENG-L01 na [especificação](../specifications/engine.md)).

## Decisão

Construir a API em **NestJS com o adapter Fastify**, expondo REST + OpenAPI, com erros em RFC 9457 ([plano §5](../../plano%20Flow.txt); [ADR 0008](0008-convencoes.md)).

- O motor continua independente do NestJS ([ADR 0001](0001-motor-de-execucao-proprio.md)).
- O teto de 512 KB do transporte usa o `bodyLimit` (ENG-P13).
- A integração com a autenticação é provada no spike da 3.1a ([ADR 0004](0004-autenticacao-com-better-auth.md)).

## Alternativa descartada

**Fastify sem NestJS** (como no projeto Brevly, [plano §2](../../plano%20Flow.txt)). Descartada porque deixaria a cargo do projeto a estrutura de módulos, injeção de dependências e guards que a arquitetura pede e o NestJS já oferece.

## Consequências

**Positivas**

- Convenção de módulos para `auth`, `organizations`, `workflows` e `executions`.
- Guards concentram a leitura da sessão e a autorização.
- O adapter mantém o Fastify como camada HTTP.

**Negativas**

- Mais abstrações para aprender (decorators, injeção de dependências).
- Parte dos exemplos e bibliotecas do NestJS supõe Express e precisa ser conferida com Fastify.
- Nas rotas com JSON externo, o parser JSON padrão precisa dar lugar ao leitor próprio ([ADR 0006](0006-leitor-de-json-proprio-e-armazenamento.md)).
- A integração com o Better Auth ainda não está provada.

## Condição de revisão

Reabrir se o adapter Fastify impedir o cumprimento de ENG-P13 ou ENG-L01, ou se o spike da 3.1a revelar uma incompatibilidade que o plano B de autenticação não resolva.
