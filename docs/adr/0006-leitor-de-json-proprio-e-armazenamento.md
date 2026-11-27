# ADR 0006 — Leitor de JSON próprio e armazenamento do grafo

## Status

Aceito — 27/11/2026

## Contexto

O JSON externo precisa ter a profundidade limitada, membros repetidos recusados e números validados pelo texto original, antes de existir objeto. O rascunho deve voltar como foi enviado, e a versão publicada é imutável ([regras de leitura](../specifications/engine.md#leitura-do-json-externo); [versões](../specifications/engine.md#8-versões-disparo-reprocessamento-e-retenção)).

## Decisão

- **Leitor iterativo de tokens**, sem recursão, único para todo JSON externo (ENG-L01), com limite de profundidade (ENG-L02), recusa de membro repetido (ENG-L03) e texto exato dos números preservado (ENG-L04).
- **Rascunho gravado como `text`**: `graph` e `layout` guardam o texto recebido, sem normalizar valores (ENG-P19).
- **Versão publicada gravada como `jsonb` normalizado**: em qualquer origem, o grafo passa pelo mesmo leitor e pela validação, e a versão guarda o valor já convertido, nunca o texto (ENG-P02).

| Origem da publicação | Caminho até a versão                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direta               | O corpo passa pelo transporte e pelo leitor antes de o workflow ser consultado; depois vêm 404, arquivamento, validação e gravação (ENG-L01, ENG-P17, ENG-P22)                         |
| Seed                 | O grafo passa pelo mesmo leitor e segue as regras da publicação direta (ENG-L01, ENG-P02)                                                                                              |
| A partir do rascunho | Numa transação, nesta ordem: trava `FOR UPDATE` do workflow (sem linha → 404), checagem de arquivamento, leitura do texto num comando seguinte, leitor, validação e gravação (ENG-P21) |

## Alternativa descartada

- **`JSON.parse` com reviver.** Não impõe os limites antes de montar o objeto, deixa um membro repetido sobrescrever o outro em silêncio e estoura a pilha com aninhamento extremo (experimento no Node 24.21.0, com 200.000 níveis, registrado em [progress.md, 0.2](../progress.md)).
- **Rascunho em `jsonb`.** O `jsonb` não preserva o texto recebido.

## Consequências

**Positivas**

- Entradas hostis são recusadas sem estouro de pilha pelo mesmo leitor. A precedência não é única: no corpo de uma requisição, o leitor vem antes da consulta ao recurso; na publicação a partir do rascunho, o texto salvo é lido depois da trava e do arquivamento.
- As regras numéricas decidem sobre o token, sem erro de arredondamento.
- O rascunho é devolvido sem alteração de valores.

**Negativas**

- O leitor é código próprio, sensível para a segurança, a implementar e testar a fundo.
- O texto do rascunho não é validado nem consultável como JSON pelo tipo da coluna.
- A versão pode diferir do texto do rascunho: frações são convertidas para IEEE 754 e podem arredondar, inclusive para zero (ENG-L04, ENG-P02).
- O schema da subetapa 2.3 fica condicionado a esses dois tipos de armazenamento.

## Condição de revisão

Reabrir se o runtime ou uma biblioteca mantida passar a cumprir ENG-L01 a ENG-L04, se os testes mostrarem que o leitor não atende em correção ou desempenho, ou se surgir a necessidade de consultar rascunhos por SQL.
