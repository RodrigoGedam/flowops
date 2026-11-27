# ADR 0004 — Autenticação: Better Auth só para identidade e sessão

## Status

Aceito — 27/11/2026

## Contexto

O MVP precisa de cadastro, login, sessão e logout antes de abrir para terceiros, com organização derivada da sessão ([plano §4.1, §4.8 e §5](../../plano%20Flow.txt); [PRD §4](../../PRODUCT.md#4-escopo-do-mvp)). A integração do Better Auth com NestJS e Fastify ainda não foi validada.

## Decisão

- Usar o **Better Auth apenas para identidade e sessão**: cadastro, login, sessão e cookies.
- Manter **organizações e memberships em tabelas próprias**, sem o plugin de organizações ([plano §5](../../plano%20Flow.txt); [ADR 0005](0005-multi-tenancy-do-mvp.md)).
- Validar no **spike 3.1a** ([plano §10.4](../../plano%20Flow.txt)): no máximo uma sessão, em branch descartável, com NestJS e adapter Fastify, provando cadastro, login, sessão por cookie e leitura da sessão em um guard. O resultado e a decisão entram neste ADR como nota curta, o Rodrigo aprova e o código não é mesclado.
- **Plano B**, se o spike reprovar: sessão própria, com tabela de sessões, argon2 e cookie `httpOnly`.
- CSRF e cookies seguros seguem o modelo de sessão adotado (3.1b).

## Alternativa descartada

**Plugin de organizações do Better Auth.** Descartado para que o modelo de tenancy e a autorização, prioridades de aprendizado, fiquem em tabelas e código do projeto e não dependam da biblioteca. A sessão própria não está descartada: é o plano B.

## Consequências

**Positivas**

- Com o Better Auth, o tratamento de credenciais e sessão não é escrito do zero.
- Adotar o plano B não muda o modelo de organizações.
- O spike limita o risco antes da implementação.

**Negativas**

- A biblioteca é uma dependência no caminho crítico de segurança, com versões e compatibilidade a acompanhar.
- Organização no cadastro, membership e autorização são código próprio.
- No plano B, hash de senha, expiração e revogação de sessão e CSRF passam a ser responsabilidade do projeto.

## Condição de revisão

O spike da 3.1a decide entre seguir com o Better Auth e o plano B. Depois disso, reabrir se a biblioteca deixar de atender a stack adotada ou tiver falha de segurança sem correção disponível.
