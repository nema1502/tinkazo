import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** El 3, 2, 1 lo usan el en vivo y el QR de un sorteo suelto, que no baja la hoja del en vivo: la suya viene con su código (#955). */
it("trae su propia hoja, y lo que la hoja anima está en ella", () => {
  expect(readFileSync("src/juntos/tres-dos-uno.ts", "utf8")).toContain('import "./tres-dos-uno.css";');
  expect(existsSync("src/juntos/tres-dos-uno.css")).toBe(true);
  const css = readFileSync("src/juntos/tres-dos-uno.css", "utf8");
  expect(css).toMatch(/\.jv-tres \{[^}]*position: fixed; inset: 0;/u);
  for (const [, anima] of css.matchAll(/animation: (jv-[a-z]+)/gu)) expect(css).toContain(`@keyframes ${anima} `);
  // Y no quedó otra copia, que se despareja.
  expect(readFileSync("src/juntos/juntos.css", "utf8")).not.toContain("jv-tres");
});
