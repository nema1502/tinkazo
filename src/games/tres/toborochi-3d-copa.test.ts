import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { disposicion, geoDe, puntoDe, type Geo, type Pant } from "../pixi/toborochi-arbol";
import { ADORNO_MAX, APLASTE, capasDeFlores, copaDe, fondoDelTronco, panzaDe } from "./toborochi-3d-copa";
import { distanciaDe, profMax } from "./toborochi-3d-mapa";

/**
 * El toborochi se reconoce con cualquier cantidad de gente: el tronco de botella, la copa llena de flores de adorno que no se
 * confunden con las de las personas, y ninguna flor clavada en otra, en la copa ni en el tronco.
 */

const PANTALLAS: Pant[] = [
  { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 },
  { w: 1280, h: 720, k: 1, top: 82, bottom: 614 },
  { w: 994, h: 768, k: 1.07, top: 32, bottom: 660 },
  { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 },
  { w: 390, h: 462, k: 0.64, top: 32, bottom: 400 },
];
const CUANTOS = [2, 5, 8, 12, 25, 40, 60, 100, 200];
const arboles = (): [string, Geo, number][] => PANTALLAS.flatMap((p) => CUANTOS.map((n): [string, Geo, number] => [`${p.w} por ${p.h} con ${n}`, geoDe(p, n), n]));

/** Dónde se ve en el plano de las flores un punto de atrás: la cámara está de frente, a la altura del medio de la zona. */
const visto = (g: Geo, x: number, y: number, z: number): { x: number; y: number; k: number } => {
  const k = distanciaDe(g.h) / (distanciaDe(g.h) - z), ojo = g.suelo - (g.top + g.bottom) / 2;
  return { x: (x - g.cx) * k, y: ojo + (y - ojo) * k, k };
};

describe("el toborochi se reconoce", () => {
  it("el tronco se ve por lo menos dos veces más alto que ancho, con cualquier cantidad de gente", () => {
    for (const [caso, g] of arboles()) expect((g.suelo - g.copa.base) / panzaDe(g), caso).toBeGreaterThanOrEqual(2);
  });

  it("la copa está siempre llena: detrás de cada lugar de una flor hay un racimo, y más de doscientas flores de adorno", () => {
    for (const [caso, g, n] of arboles()) {
      const c = copaDe(g);
      expect(c.adornos.length, caso).toBeGreaterThan(200);
      const bolas = c.racimos.map((r) => ({ ...visto(g, r.x, r.y, r.z), r: r.r }));
      const sueltas = disposicion(n).lugares.filter((l) => {
        const q = puntoDe(g, l), x = q.x - g.cx, y = g.suelo - q.y;
        return !bolas.some((b) => Math.hypot((x - b.x) / (b.r * b.k), (y - b.y) / (b.r * b.k * APLASTE)) < 1);
      });
      expect(sueltas.length, caso).toBe(0);
    }
  });

  it("con dos personas y con doscientas es el mismo árbol: los mismos racimos, llenos de flores", () => {
    for (const p of PANTALLAS) {
      const a = copaDe(geoDe(p, 2)), b = copaDe(geoDe(p, 200));
      expect(a.racimos.length).toBe(b.racimos.length);
      // Con mucha gente las de adorno son más chicas, y por eso van más: lo que cubren no baja de la mitad.
      const cubren = (c: typeof a): number => c.adornos.reduce((s, x) => s + x.r * x.r, 0);
      expect(cubren(b) / cubren(a)).toBeGreaterThan(0.5);
    }
  });

  it("no se sale de la pantalla por los costados ni se mete en la barra de arriba", () => {
    for (const [caso, g] of arboles()) for (const r of copaDe(g).racimos) {
      const q = visto(g, r.x, r.y, r.z);
      expect(Math.abs(q.x) + r.r * q.k, caso).toBeLessThanOrEqual(g.w / 2 + 1);
      expect(q.y + r.r * q.k * APLASTE, caso).toBeLessThanOrEqual(g.suelo - g.top + 1);
    }
  });
});

describe("ninguna flor de adorno se confunde con la de una persona", () => {
  it("son mucho más chicas y van detrás de todas", () => {
    for (const [caso, g] of arboles()) {
      const c = copaDe(g);
      const masHonda = -0.76 * profMax(g.h);
      for (const a of c.adornos) {
        expect(a.r, caso).toBeLessThanOrEqual(g.r * ADORNO_MAX);
        // Ni la punta de sus pétalos llega a la flor más honda de la gente, aunque esa se ladee con el viento.
        expect(a.z + 0.4 * a.r, caso).toBeLessThan(masHonda - 0.4 * g.r);
      }
    }
  });

  it("la copa sale solo del árbol: no recibe quién juega ni quién gana, y siempre es la misma", () => {
    expect(copaDe.length).toBe(1);
    const g = geoDe(PANTALLAS[1]!, 12);
    expect(copaDe(g)).toEqual(copaDe(geoDe(PANTALLAS[1]!, 12)));
    const fuente = readFileSync(new URL("./toborochi-3d-copa.ts", import.meta.url), "utf8");
    expect(fuente).not.toMatch(/ganador|Math\.random|from "three"/);
  });
});

describe("nadie se clava en nadie", () => {
  it("ninguna flor le tapa la cara a otra, y las que se pisan van a distinta profundidad", () => {
    for (const [caso, g, n] of arboles()) {
      const ls = disposicion(n).lugares, z = capasDeFlores(ls, g), ps = ls.map((l) => puntoDe(g, l));
      ps.forEach((a, i) => ps.slice(i + 1).forEach((b, k) => {
        const lejos = Math.hypot(a.x - b.x, a.y - b.y) / g.r, hueco = Math.abs((z[i] as number) - (z[i + 1 + k] as number)) / g.r;
        // La cara ocupa el medio radio del centro. Con más de 64 personas las flores van sin cara.
        if (n <= 64) expect(lejos, caso).toBeGreaterThan(1.45);
        else expect(lejos, caso).toBeGreaterThan(0.95);
        if (lejos < 1.8) expect(hueco, `${caso}: a ${lejos.toFixed(2)}`).toBeGreaterThan(0.33);
      }));
      expect(Math.max(...z.map(Math.abs)), caso).toBeLessThanOrEqual(profMax(g.h));
    }
  });

  it("el tronco queda atrás de la flor que cae girando", () => {
    for (const [caso, g] of arboles()) expect(fondoDelTronco(g) + (panzaDe(g) / 2) * 1.1, caso).toBeLessThan(-0.8 * g.r);
  });
});
