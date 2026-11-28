# FlowOps

Plataforma multi-tenant de automação de workflows, com motor de execução próprio. O projeto serve como portfólio e ambiente de aprendizado. Consulte o [PRD](PRODUCT.md) para conhecer o escopo do MVP.

## Ambiente local

Use Node.js 24 LTS (versão exata em [`.nvmrc`](.nvmrc)), pnpm 12.21.0 e Git. No Windows, use o Git Bash para os comandos de higiene e para a checagem completa de formatação.

```sh
pnpm install --frozen-lockfile
pnpm format:check
```

Instale as extensões EditorConfig e Prettier no editor. Ative a formatação ao salvar com a versão de Prettier instalada pelo projeto. Adicione suas alterações ao índice antes de usar `pnpm format:check` ou `pnpm format`. Para conferir um único arquivo do índice, use, por exemplo, `pnpm format:check README.md`.

Use apenas dados fictícios em exemplos, testes e demonstrações. Consulte o [índice técnico](docs/technical/README.md) para conhecer a estrutura e as verificações do projeto.
