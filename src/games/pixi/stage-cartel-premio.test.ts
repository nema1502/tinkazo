import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { premioDelCartel, premioEnRenglones } from "./stage-cartel";

/** El cartel del ganador en el show de un lugar dice qué se lleva (issue #630), y en los demás queda como siempre. */

const TRES = "1.er premio: Bici, 2.º premio: Parlante, 3.er premio: Polera";

describe("lo que se lleva, en el cartel", () => {
  it("el premio del lugar del show, el mismo del comprobante", () => {
    expect([3, 2, 1].map((l) => premioDelCartel(TRES, l))).toEqual(["Polera", "Parlante", "Bici"]);
  });

  it("sin lugar o sin un premio por lugar, nada", () => {
    expect(premioDelCartel(TRES, null)).toBe("");
    expect(premioDelCartel(TRES, undefined)).toBe("");
    expect(premioDelCartel("Una pizza", 1)).toBe("");
    expect(premioDelCartel("1.er premio: Bici, 3.er premio: Polera", 2)).toBe("");
  });
});

describe("el número de cada premio, cuando salen juntos los que faltaban", () => {
  it("el cartel, las medallas de la ruleta y las argollas del sapo lo piden al show: nunca vuelven a contar desde uno", () => {
    const leer = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");
    const cartel = leer("./stage.ts"), ruleta = leer("./wheel.ts"), sapo = leer("./sapo.ts");
    expect(cartel).not.toContain("${i + 1}. ");
    expect(cartel.match(/\$\{numeroDelPremio\(i\)\}\. /g)).toHaveLength(4);
    expect(ruleta).toContain("numero: numeroDelPremio(k)");
    expect(sapo).toContain("numero = numeroDelPremio(lugar - 1)");
    expect(sapo).not.toContain("${lugar}");
  });
});

/** Diez píxeles por letra a la escala 1: el ancho de un texto sin la página. */
const medir = (s: string): number => [...s].length * 10;

describe("el premio del cartel, sin bajar de la letra que se lee", () => {
  it("si entra, en un renglón y a su tamaño", () => {
    expect(premioEnRenglones("Se lleva: Termo", 300, medir, 0.8)).toEqual({ lineas: ["Se lleva: Termo"], escala: 1, cortado: false });
  });

  it("si no entra en uno, en dos renglones, nunca más chico que el piso", () => {
    const a = premioEnRenglones("Se lleva: Bicicleta de montaña", 200, medir, 0.8);
    expect(a.cortado).toBe(false);
    expect(a.lineas.length).toBeLessThanOrEqual(2);
    expect(a.escala).toBeGreaterThanOrEqual(0.8);
    for (const l of a.lineas) expect(medir(l) * a.escala).toBeLessThanOrEqual(200);
    expect(a.lineas.join(" ")).toBe("Se lleva: Bicicleta de montaña");
  });

  it("si ni en dos renglones entra, se corta con puntos suspensivos y la letra queda en el piso", () => {
    const largo = "Se lleva: Una bicicleta de montaña con casco, luces, candado y canasta para el mercado";
    const a = premioEnRenglones(largo, 200, medir, 0.8);
    expect(a.cortado).toBe(true);
    expect(a.lineas.length).toBeLessThanOrEqual(2);
    expect(a.escala).toBeGreaterThanOrEqual(0.8);
    for (const l of a.lineas) expect(medir(l) * a.escala).toBeLessThanOrEqual(200);
    expect(a.lineas.at(-1)?.endsWith("…")).toBe(true);
    expect(a.lineas.join(" ").startsWith("Se lleva: Una bicicleta")).toBe(true);
  });

  it("una palabra sola larguísima también se corta, sin achicarse más", () => {
    const a = premioEnRenglones("Se lleva: Superbicicletaconcanastayluces".repeat(3), 150, medir, 0.9);
    expect(a.cortado).toBe(true);
    expect(a.escala).toBeGreaterThanOrEqual(0.9);
    for (const l of a.lineas) expect(medir(l) * a.escala).toBeLessThanOrEqual(150);
  });
});
