import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

/**
 * El auditor de modos mira el botón de la lista en grande a 320 px. Desde que es un botón de solo ícono, su nombre está en
 * `aria-label`, no en el texto: el auditor lo lee de ahí y lo compara con el texto de cada idioma, así su rojo es de verdad.
 */
describe("el auditor de modos y el botón de la lista en grande", () => {
  const guion = readFileSync("scripts/audit-modos.mjs", "utf8");
  const html = readFileSync("index.html", "utf8");

  it("el botón es de solo ícono y su nombre va en aria-label", () => {
    expect(html).toMatch(/<button class="solo-ico"[^>]*id="btn-sala"[^>]*data-i-aria="salaBtn"[^>]*><\/button>/);
  });

  it("el auditor lee el aria-label y espera el texto de cada idioma", () => {
    const bloque = guion.slice(guion.indexOf("async function botonDeLaListaA320"), guion.indexOf("async function botonDeLaListaA320") + 2500);
    expect(bloque).toContain("getAttribute('aria-label')");
    for (const l of ["es", "en"] as const) {
      const texto = T[l].salaBtn as string;
      expect(bloque, l).toContain(`/^${texto}$/`);
    }
  });
});
