/** Los contornos de las figuras (`src/personajes/contornos.ts`) son los del muñeco de los juegos, y se leen como se escribieron. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leer } from "../../src/personajes/trazos.ts";
import { CABEZA, CUERPO, huellaDeLosMoldes, TINTA } from "./contornos-piezas.mjs";
import { COMO, escribirContornos } from "./contornos-texto.mjs";

describe("los contornos del muñeco", () => {
  it("son los de las piezas y del trazado de hoy: si algo cambia, hay que correr scripts/figuras-de-vinilo.mjs y mirar cómo quedó", () => {
    const codigo = readFileSync(new URL("../../src/personajes/contornos.ts", import.meta.url), "utf8");
    expect(/Huella: ([\da-f]{16})/.exec(codigo)?.[1]).toBe(huellaDeLosMoldes());
  });

  it("están todas las piezas, y ninguna de más", () => {
    expect(Object.keys(leer()).sort()).toEqual([...Object.keys(CABEZA), ...Object.keys(CUERPO)].sort());
  });

  it("lo que va a mano se lee como se escribió, con su color y su grosor", () => {
    let miradas = 0;
    for (const [nombre, partes] of Object.entries({ ...CABEZA, ...CUERPO })) partes.forEach((p, i) => {
      if (!p.v) return;
      const leida = leer()[nombre][i];
      expect([leida.tinta, leida.ancho], `${nombre} ${i}`).toEqual([TINTA[p.tinta], Math.round((p.ancho ?? 0) * 10) / 10]);
      expect(leida.v).toHaveLength(p.v.length);
      // Lo que está lejos del punto de antes se guarda más grueso: hasta medio punto, que en una figura de 160 píxeles es uno y medio.
      leida.v.forEach(([x, y], k) => expect(Math.hypot(x - p.v[k][0], y - p.v[k][1]), `${nombre} ${i}`).toBeLessThan(0.5));
      miradas++;
    });
    expect(miradas).toBeGreaterThan(80);
  });

  it("el texto no lleva una barra ni una comilla que haya que escribir dos veces, y una pieza que no entra avisa", () => {
    const texto = escribirContornos({ a: [{ tinta: "ropa", ancho: 1, v: [[0, 0], [21, -21], [-0.2, 0.2]] }] }, TINTA);
    expect(texto).not.toMatch(/["\\]/);
    expect(texto.charCodeAt(1) - 35).toBe(COMO.trazo);
    expect(() => escribirContornos({ a: [{ tinta: "ropa", ancho: 9.9, v: [[0, 0]] }] }, TINTA)).toThrow("no entra");
  });
});
