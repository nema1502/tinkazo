import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE } from "../../ejemplo";
import { clave } from "../../personajes/clave";
import { archivoDe, ELENCO, primerNombre } from "./elenco-datos";
import { saludaConLaDerecha } from "./escena";
import { CUADROS, ladoDeLaTira } from "./tira";

describe("la gente que se turna en la entrada", () => {
  it("saluda con la mano de la derecha de la pantalla: a la izquierda está la llama", () => {
    for (const n of ELENCO) expect(saludaConLaDerecha(clave(n)!), n).toBe(true);
  });

  it("cada quien con su nombre y su dibujo quieto, liviano", () => {
    expect(new Set(ELENCO.map(primerNombre)).size).toBe(ELENCO.length);
    ELENCO.forEach((n, i) => expect(statSync(`public${archivoDe(i)}`).size, n).toBeLessThan(20 * 1024));
  });

  it("las dos primeras son de la lista de ejemplo, y sus nombres no se escriben en otro lado", () => {
    expect(ELENCO.slice(0, 2).every((n) => SAMPLE.includes(n))).toBe(true);
    const codigo = readFileSync("src/ingreso/escena/elenco-datos.ts", "utf8");
    for (const n of ELENCO.slice(0, 2)) expect(codigo).not.toContain(primerNombre(n));
  });

  it("una tira nunca pasa de 512 por cuadro, y en un celular entra en 4096", () => {
    expect(ladoDeLaTira(2000, 3, true)).toBe(512);
    expect(ladoDeLaTira(2000, 3, false) * Math.max(...Object.values(CUADROS))).toBeLessThanOrEqual(4096);
    expect(ladoDeLaTira(110, 1, false)).toBe(256);
  });
});
