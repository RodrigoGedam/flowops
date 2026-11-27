# ADR 0005 — Multi-tenancy do MVP

## Status

Aceito — 27/11/2026

## Contexto

O produto é um SaaS multi-tenant e precisa isolar os dados das organizações em toda operação do servidor, com um escopo de MVP pequeno ([plano §4.1, §6 e §8](../../plano%20Flow.txt); [PRD §4 e §7](../../PRODUCT.md#7-requisitos-não-funcionais-do-mvp)).

## Decisão

- Cada usuário cria **uma organização** no cadastro e é `owner` dela. Não há convites, troca de organização nem outros papéis.
- O modelo de dados já suporta várias organizações e membros.
- A organização é **derivada da sessão**; um identificador vindo do cliente nunca é aceito sem validação. A autorização é feita no servidor em toda operação em nome do usuário ([plano §6](../../plano%20Flow.txt)).
- O **filtro pela organização da sessão vale para as operações feitas em nome do usuário**. A captura de jobs e a retenção são rotinas internas do worker, sem sessão: preservam o vínculo dos dados com a organização e seguem os predicados e as travas da ENG-J03 e da ENG-R08 ([especificação](../specifications/engine.md)).
- Listagens retornam só dados da organização da sessão (subetapa 3.6).
- Um **seed cria uma segunda organização** para os testes de isolamento (subetapas 3.2, 3.4 e 3.6).

Nas operações por ID, a ordem é fixa (ENG-P22 na [especificação](../specifications/engine.md#8-versões-disparo-reprocessamento-e-retenção)):

1. **Admissão** pelo transporte e pelo leitor de JSON. Um corpo recusado aqui recebe 413, 400 ou 422, iguais para qualquer ID, porque o recurso não é consultado.
2. **Consulta com escopo da organização**, que decide o **404**: recurso de outra organização é indistinguível de ID inexistente.
3. Só então, as **validações de conteúdo e de estado**.

Exemplo: salvar o rascunho com `9007199254740991.1` no `value` de uma condição dá 422 (ENG-V28) num workflow próprio, não arquivado, e 404 num ID alheio ou inexistente.

## Alternativa descartada

**Multi-tenancy completo já no MVP** (convites, várias organizações por usuário, workspaces e matriz de papéis). Adiado para manter o MVP pequeno; é não objetivo ([PRD §8](../../PRODUCT.md#8-não-objetivos-do-mvp)). Responder **403** a recurso alheio também fica fora, porque confirmaria que o ID existe.

## Consequências

**Positivas**

- Superfície de autorização pequena e testável com casos negativos.
- Ampliar para vários membros não exige trocar o modelo básico.
- A resposta não revela a existência de recursos de outra organização.

**Negativas**

- Não há colaboração entre usuários no MVP.
- Toda consulta feita em nome do usuário precisa filtrar pela organização; um filtro esquecido vaza dados. O RLS ainda é só uma defesa adicional a avaliar ([plano §6](../../plano%20Flow.txt)).
- Cada rota nova precisa repetir os testes de isolamento.
- O 404 uniforme dificulta distinguir erro de ID de falta de acesso ao depurar.

## Condição de revisão

Reabrir quando convites, várias organizações por usuário ou novos papéis entrarem no escopo, ou quando a avaliação de RLS indicar que ele deve ser adotado.
