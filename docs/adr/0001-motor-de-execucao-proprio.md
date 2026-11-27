# ADR 0001 — Motor de execução próprio

## Status

Aceito — 27/11/2026

## Contexto

O FlowOps é uma plataforma de automação inspirada em ferramentas existentes e é o projeto principal de um portfólio voltado a aprendizado. O diferencial técnico definido é o motor de execução de workflows, testável sem o framework web ([plano §2 e §3](../../plano%20Flow.txt); [PRD §1](../../PRODUCT.md#1-problema-e-visão)).

## Decisão

Implementar o motor no próprio projeto:

- pacote TypeScript puro (`packages/workflow-engine`), sem I/O e sem depender de React, NestJS ou Redis ([plano §6, §7 e subetapas 2.1 e 2.2](../../plano%20Flow.txt));
- a aplicação passa ao motor a flag de injeção de falhas e os limites ([especificação, "Como ler"](../specifications/engine.md#como-ler));
- semântica fixada nas regras `ENG-*` da [especificação do motor](../specifications/engine.md), cada uma com resultado verificável por teste;
- no MVP, DAG sem loops, junções, paralelismo ou código do usuário ([plano §4.3](../../plano%20Flow.txt); ENG-G08).

## Alternativa descartada

**Encapsular um motor existente como solução principal** (ou entregar só um clone visual). Descartada porque o motor é justamente o que o projeto quer demonstrar e aprender: modelagem de domínio, estados, concorrência, consistência e recuperação de falhas ([plano §2 e §3](../../plano%20Flow.txt)).

## Consequências

**Positivas**

- Regras de grafo, condição, transformação e estados testáveis em unidade, sem banco nem servidor.
- Controle total da semântica, que fica documentada e rastreável até os testes.
- O diferencial do portfólio fica visível no código.

**Negativas**

- Validação, execução, máquina de estados e casos extremos são código próprio para especificar, implementar e manter.
- O escopo funcional é estreito: três tipos de nó, mais `fault_injection` atrás de flag.
- Recursos que um motor pronto poderia oferecer, como junções e paralelismo, só chegam com especificação própria (expansão 5.7).

## Condição de revisão

Reabrir se o objetivo do portfólio deixar de ter o motor como diferencial ([plano §3](../../plano%20Flow.txt)) ou se a etapa 2 mostrar que o motor não cabe no orçamento das subetapas, mesmo depois de dividi-las ([plano §10.1](../../plano%20Flow.txt)).
