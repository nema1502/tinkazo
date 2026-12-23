/** Los contornos de las figuras (`src/personajes/contornos.ts`) son los del muñeco de los juegos, y se leen como se escribieron. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leer } from "../../src/personajes/trazos.ts";
import { CABEZA, CUERPO, huellaDeLosMoldes, TINTA } from "./contornos-piezas.mjs";
import { COMO, escribirContornos } from "./contornos-texto.mjs";

const G = "../../src/games/tres/gente/";
const { Taller } = await import(`${G}malla.ts`), { moldearCuerpo } = await import(`${G}ropa.ts`), { craneo } = await import(`${G}cabeza.ts`), { moldearPelo } = await import(`${G}pelos.ts`), { TINTA: M } = await import(`${G}cosas.ts`);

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

  it("la llama de la remera y la de la gorra miran para el mismo lado que las del muñeco", () => {
    // Para qué lado queda el cuello: dónde está lo de más arriba de la llama, contado desde lo de más abajo.
    const mira = (v) => { const ys = v.map(([, y]) => y), y0 = Math.min(...ys), alto = Math.max(...ys) - y0, medio = (va) => { const xs = v.filter(([, y]) => va((y - y0) / alto)).map(([x]) => x); return xs.reduce((a, b) => a + b, 0) / xs.length; }; return medio((k) => k > 0.75) - medio((k) => k < 0.4); };
    const muneco = (hace, tinta, va) => { const t = new Taller(0); hace(t); return Array.from({ length: t.pos.length / 3 }, (_, i) => i).filter((i) => t.dat[4 * i + 3] === tinta && t.pos[3 * i + 2] > 0 && va(t.pos[3 * i], t.pos[3 * i + 1])).map((i) => [t.pos[3 * i], t.pos[3 * i + 1]]); };
    const remera = muneco((t) => moldearCuerpo(t, "remera", "nada", ""), M.ropa2, (x, y) => Math.abs(x) < 7 && y > 13 && y < 27.6), gorra = muneco((t) => moldearPelo(t, craneo("suave"), "gorra", "nada"), M.tinta, () => true);
    for (const [nombre, tinta, suya] of [["remera", TINTA.ropa2, remera], ["gorra", TINTA.tinta, gorra]]) {
      const dibujada = leer()[nombre].filter((p) => p.tinta === tinta && p.ancho && p.v.length === 2).flatMap((p) => p.v);
      expect(Math.abs(mira(suya)), nombre).toBeGreaterThan(1);
      expect(Math.sign(mira(dibujada)), nombre).toBe(Math.sign(mira(suya)));
    }
  });

  it("el texto no lleva una barra ni una comilla que haya que escribir dos veces, y una pieza que no entra avisa", () => {
    const texto = escribirContornos({ a: [{ tinta: "ropa", ancho: 1, v: [[0, 0], [21, -21], [-0.2, 0.2]] }] }, TINTA);
    expect(texto).not.toMatch(/["\\]/);
    expect(texto.charCodeAt(1) - 35).toBe(COMO.trazo);
    expect(() => escribirContornos({ a: [{ tinta: "ropa", ancho: 9.9, v: [[0, 0]] }] }, TINTA)).toThrow("no entra");
  });
});
