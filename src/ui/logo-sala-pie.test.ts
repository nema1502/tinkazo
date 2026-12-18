import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El logo no cambia la lista en grande de quien no lo usa: su frase de abajo (si falta alguien antes de sellar, que la lista
 * ya no cambia después) se sigue leyendo en voz alta antes de sortear. Solo el resultado en grande la esconde, como antes.
 */
describe("la frase de abajo de la lista en grande", () => {
  it("se ve, con logo y sin logo", () => {
    const css = readFileSync("src/styles.css", "utf8") + readFileSync("src/logo.css", "utf8");
    expect(css).not.toMatch(/\.sala:not\(\.pantalla\) \.sala-pie[^{]*\{\s*display: none/);
    expect(css).not.toMatch(/\.sala:has\([^)]*\) \.sala-pie[^{]*\{\s*display: none/);
    expect(css).toContain(".pantalla .sala-pie:not(.sin-sello) { display: none; }");
  });
});
