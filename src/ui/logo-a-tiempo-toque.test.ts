// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Tu logo no se abre desde el toque de Sellar: también en el primer tramo, antes de que el sello salga camino a la red (se
 * pregunta la red a la billetera, se espera la llave) y mientras se pide proteger la cuenta. En ese tramo todavía no hay
 * lista sellada ni sello en camino, así que la guarda mira el toque mismo.
 */

describe("la guarda del logo vale desde el toque de Sellar", () => {
  it("con el toque en curso, el sorteo cuenta como sin terminar", async () => {
    const T = await import("./logo-a-tiempo");
    expect(T.sorteoSinTerminar()).toBe(false);
    T.marcarTocoSellar(true);
    expect(T.sorteoSinTerminar()).toBe(true);
    T.marcarTocoSellar(false);
    expect(T.sorteoSinTerminar()).toBe(false);
  });

  it("freeze lo marca apenas empieza y lo suelta al terminar, bien o mal", () => {
    const f = readFileSync("src/ui/freeze.ts", "utf8");
    const freeze = f.slice(f.indexOf("export async function freeze("), f.indexOf("function puedeSellarConLaLlave("));
    expect(freeze).toMatch(/sellandoYa = true;\n\s*marcarTocoSellar\(true\);/);
    expect(freeze).toMatch(/sellandoYa = false;\n\s*marcarTocoSellar\(false\);/);
  });
});
