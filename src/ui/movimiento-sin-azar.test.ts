import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El movimiento de la herramienta no usa el azar (#626): lo que varía sale de lo que tocó la persona, nunca de `Math.random`
 * ni de `getRandomValues`. Así nada de lo que se mueve antes de sellar puede parecerse a una elección.
 */
const raiz = process.cwd();
const archivos = [
  "src/ui/movimiento.ts",
  ...readdirSync(join(raiz, "src/ui/momentos"))
    .filter((f) => f.startsWith("mov-") && f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .map((f) => `src/ui/momentos/${f}`),
];

describe("el movimiento sin azar", () => {
  it.each(archivos)("%s no usa Math.random ni getRandomValues", (archivo) => {
    const codigo = readFileSync(join(raiz, archivo), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(codigo).not.toMatch(/Math\.random|getRandomValues/);
  });

  it("revisa también los gestos de la tecla", () => {
    expect(archivos).toContain("src/ui/momentos/mov-tecla.ts");
  });
});
