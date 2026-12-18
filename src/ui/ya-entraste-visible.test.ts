// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { yaEntrasteSeVe } from "./ya-entraste-visible";

/**
 * Al volver de entrar con la lista lista, la línea "Ya entraste. Sellá tu lista de N personas." queda para el lector de
 * pantalla (la ficha ya lo dice con la tecla). Entonces no puede contar como si estuviera a la vista: el aviso flotante de
 * que se entró, el que sí se ve, sale igual.
 */
const linea = (clase: string, display: string): HTMLElement => {
  const p = document.createElement("p");
  p.className = clase;
  p.style.display = display;
  return p;
};

describe("la línea de ya entraste", () => {
  it("cuenta como vista solo si se dibuja de verdad", () => {
    expect(yaEntrasteSeVe(null)).toBe(false);
    expect(yaEntrasteSeVe(linea("ya-entraste", "none"))).toBe(false);
    expect(yaEntrasteSeVe(linea("ya-entraste sr-only", ""))).toBe(false);
    expect(yaEntrasteSeVe(linea("ya-entraste", ""))).toBe(true);
  });

  it("la línea del markup es para el lector de pantalla, y el anuncio de la entrada pregunta con esta función", () => {
    const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
    expect(pagina).toMatch(/<p class="ya-entraste sr-only" id="ya-entraste"/);
    const wallet = readFileSync(join(process.cwd(), "src/ui/wallet-ui.ts"), "utf8");
    expect(wallet).toMatch(/if \(e\.via === "prueba" \|\| yaEntrasteSeVe\(document\.getElementById\("ya-entraste"\)\)\) return;/);
  });
});
