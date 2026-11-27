# ADR 0007 — Formatação e lint

## Status

Aceito — 27/11/2026

## Contexto

O projeto precisa de formatação aplicada pelo editor e conferida de forma automática. O `.editorconfig` já existe na raiz, criado antes do Git ([plano §9](../../plano%20Flow.txt); [`.editorconfig`](../../.editorconfig)).

## Decisão

- **Tab com largura 4** em todos os arquivos que aceitam tab, aplicado pelo `.editorconfig` e formatado e conferido pelo **Prettier**.
- **Exceção para YAML**, que não aceita tab: 4 espaços.
- `pnpm-lock.yaml` e arquivos gerados ficam no `.prettierignore`.
- UTF-8, LF, newline final e sem espaços no fim da linha (exceto em Markdown).
- **ESLint** para regras de código.
- Prettier entra na 1.1, ESLint na 1.2 e a conferência no CI na 1.3, que falha o build fora do padrão.

A configuração de referência está no [plano §9](../../plano%20Flow.txt).

## Alternativa descartada

**Indentação com espaços**, o padrão do Prettier. Descartada porque a regra definida para o projeto é tab com largura 4, com espaços só onde o formato obriga.

## Consequências

**Positivas**

- O editor já abre e salva no padrão.
- O CI torna a regra verificável, sem discussão de estilo em revisão.
- Formatação (Prettier) e regras de código (ESLint) têm responsabilidades separadas.

**Negativas**

- A regra aparece no `.editorconfig` e no Prettier e as duas precisam ficar em sincronia.
- YAML foge da regra geral.
- Duas ferramentas para configurar e manter, evitando regras de estilo conflitantes no ESLint.
- Sem as extensões recomendadas no editor, um desvio pode aparecer só no `format:check`.

## Condição de revisão

Reabrir se o Prettier ou o ESLint deixarem de atender à stack adotada, ou se as duas ferramentas entrarem em conflito sem solução por configuração.
