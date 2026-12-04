# Motor de workflows do FlowOps

## Leitor de JSON

`@flowops/workflow-engine` lê JSON externo antes das validações de negócio. `readJson` recebe texto e `readJsonBytes` recebe um `Uint8Array` que o leitor decodifica como UTF-8 estrito. As duas funções devolvem um `JsonReadResult` com a árvore (`ok: true`) ou o primeiro erro (`ok: false`).

```ts
import { readJson } from "@flowops/workflow-engine";

const text = ' { "graph": { "value": 1.50 }, "layout": {} } ';
const result = readJson(text, {
	mode: "envelope",
	defaultMaxDepth: 38,
	memberLimits: new Map([["layout", 32]]),
});

if (result.ok) {
	const { start, end } = result.node;
	const original = text.slice(start, end); // Mantém o token 1.50.
}
```

- Em modo `document`, `maxDepth` vale para o documento inteiro. Um escalar tem profundidade zero. Cada objeto ou array acrescenta um nível.
- Em modo `envelope`, cada membro do objeto raiz tem a própria contagem. `memberLimits` pode definir limites por nome decodificado. `defaultMaxDepth` vale para nomes sem limite próprio e para documentos cuja raiz é um array ou escalar.
- As duas funções exigem limites inteiros seguros a partir de zero. Um limite inválido lança `RangeError` antes da leitura do documento, inclusive para membros ausentes.
- Strings e nomes preservam escapes de substitutos UTF-16 sem par e de U+0000 como unidades de código, da mesma forma que `JSON.parse`. As validações de entrada, rascunho e literais decidem quando recusá-los (ENG-P10, P18 e V27).
- Objetos guardam `members` na ordem do texto. Cada membro tem `name` decodificado e `value` como nó. Arrays guardam `items`. Um nó numérico guarda `text` com o token exato e `value` com sua conversão para `Number`.
- `start` e `end` são índices UTF-16 na string original, com `end` exclusivo. Para trabalhar com recortes, mantenha também a string passada a `readJson`.
- `malformed` pode informar `position`. `too_deep` e `duplicate_member` informam o escopo `document` ou `member`. O `pointer` de um duplicado é relativo à raiz do escopo e segue o RFC 6901.

Na raiz do workspace, execute `pnpm --filter @flowops/workflow-engine test`. A [nota técnica da 2.1a](../../docs/technical/2.1a-leitor-json.md) detalha a leitura, os erros e as verificações.

## Validação estrutural

`validateGraphStructure(node, options?)` recebe o `JsonNode` de uma leitura bem-sucedida e aplica ENG-V01 a V10.

```ts
import { readJson, validateGraphStructure } from "@flowops/workflow-engine";

const text = '{"schemaVersion":1,"nodes":[{"id":"t","type":"manual_trigger","config":{}}],"edges":[]}';
const parsed = readJson(text, { mode: "document", maxDepth: 38 });
if (parsed.ok) {
	const result = validateGraphStructure(parsed.node, { maxNodes: 50, maxEdges: 100 });
	// result.ok discrimina graph e errors.
}
```

- `maxNodes` e `maxEdges` têm padrão 50 e 100, respectivamente. Cada opção exige um inteiro seguro maior ou igual a 1. Opções inválidas lançam `RangeError`.
- `{ ok: false, errors }` devolve os erros em ordem de regra e de índice, com `ruleId`, `code`, `detail` e os campos de localização aplicáveis (`nodeId`, `edgeId`, `pointer`).
- `{ ok: true, graph }` devolve o grafo tipado. As listas e os objetos de nós e conexões são novos. Cada `config` referencia o objeto da árvore do leitor e deve ser tratado como somente leitura.

O sucesso cobre a estrutura e não autoriza publicação ou execução. A 2.1c expõe o `validateGraph` completo. [Nota técnica da 2.1b1](../../docs/technical/2.1b1-validacao-estrutural.md)
