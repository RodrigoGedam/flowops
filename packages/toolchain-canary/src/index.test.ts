import { expect, test } from "vitest";
// Com ESM e NodeNext, o import usa o nome do arquivo emitido pelo TypeScript.
import { add } from "./index.js";

test("adds two numbers", () => {
	expect(add(2, 3)).toBe(5);
});
