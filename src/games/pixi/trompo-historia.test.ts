import { describe, expect, it } from "vitest";
import { hash } from "../tres/ids";
import { CABEN, GRANDES, SALTA, SUBE, VUELVE, altoDePersona, cuandoLoEngancha, cuandoSuben, lugaresDelFinal, paraLosGolpes, radioEnMano, salto, sitioDe, terminaConVarios, tiro, vuelo, type Salida } from "./trompo-historia";

/**
 * La historia del trompo, en cuentas: nadie se para encima de nadie, ningún trompo que vuelve a la mano atraviesa a otra persona, y
 * con varios premios cada uno sube a su hora, sin alargar el juego.
 */

/** Una salida cualquiera de las que da el juego: desde adentro del ruedo hacia afuera, con la fuerza de un golpe de verdad. */
function salidas(cuantas: number, sacado: boolean): Salida[] {
  return Array.from({ length: cuantas }, (_, i) => {
    const r = 0.1 + 0.72 * hash(i, 1), a = hash(i, 2) * Math.PI * 2, hacia = a + (hash(i, 3) - 0.5) * 1.2, v = sacado ? 4 + 8 * hash(i, 4) : 2.5 * hash(i, 4);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: Math.cos(hacia) * v, vy: Math.sin(hacia) * v, vz: 1.2 + 0.9 * hash(i, 5), sacado };
  });
}
const mano = (l: { x: number; y?: number; z: number }, alto: number): { x: number; y: number; z: number } => ({ x: l.x + 0.3 * alto, y: (l.y ?? 0) + 0.66 * alto, z: l.z + 0.1 * alto });

describe("dónde se para cada quien", () => {
  it("todos atrás del ruedo, separados, y en el mismo lugar siempre", () => {
    for (const parada of [false, true]) for (const n of [2, 3, 5, 8, 9, 12, 14, 15, 30, CABEN]) {
      const l = Array.from({ length: n }, (_, i) => sitioDe(i, n, parada)), alto = altoDePersona(n);
      l.forEach((p, i) => {
        expect(p.z).toBeLessThan(0);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(1.55);
        for (const q of l.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z), `${n} parada ${parada}`).toBeGreaterThan(alto * 0.72);
      });
    }
  });

  it("quienes llegan al final se paran en la tiza sin cruzarse, y con más de ocho se quedan donde estaban", () => {
    for (const parada of [false, true]) for (let m = 2; m <= 8; m++) {
      const n = 14, ids = Array.from({ length: m }, (_, i) => (i * 5 + 3) % n), donde = (i: number): { x: number; z: number } => sitioDe(i, n, parada), l = lugaresDelFinal(ids, donde);
      expect(l.size).toBe(m);
      const orden = [...ids].sort((a, b) => donde(a).x - donde(b).x || a - b), xs = orden.map((id) => l.get(id)!.x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(0.1);
    }
    expect(lugaresDelFinal(Array.from({ length: 9 }, (_, i) => i), (i) => sitioDe(i, 14, false)).size).toBe(0);
  });

  it("el salto a la tiza empieza y termina en el piso, y pasa por arriba", () => {
    const a = { x: -1, z: -1.6 }, b = { x: 0.4, z: -1 };
    expect(salto(a, b, 0)).toEqual({ ...a, y: 0 });
    expect(salto(a, b, 5)).toEqual({ ...b, y: 0 });
    expect(salto(a, b, SALTA / 2).y).toBeGreaterThan(altoDePersona(14) * 1.4);
    // Desde una grada baja al piso.
    expect(salto({ ...a, y: 0.3 }, b, 0).y).toBe(0.3);
    expect(salto({ ...a, y: 0.3 }, b, 5).y).toBe(0);
  });
});

describe("la piola lo trae de vuelta", () => {
  it("sale de donde salió, llega a la mano antes de 1,1 y ahí se queda", () => {
    for (const sacado of [true, false]) for (const o of salidas(400, sacado)) {
      const m = mano(sitioDe(3, 12, false), 0.4), llega = cuandoLoEngancha(o) + VUELVE, fin = vuelo(o, llega, m);
      expect(llega).toBeLessThan(1.1);
      expect(vuelo(o, 0, m)).toMatchObject({ x: o.x, z: o.y, y: 0, tam: 1 });
      expect(Math.hypot(fin.x - m.x, fin.y - m.y, fin.z - m.z)).toBeLessThan(1e-9);
      expect(vuelo(o, 9, m)).toMatchObject({ tam: 0, piola: 1 });
    }
  });

  it("va seguido: ni un salto cuando lo engancha ni cuando llega", () => {
    for (const o of [...salidas(60, true), ...salidas(60, false)]) {
      const m = mano(sitioDe(6, 12, false), 0.4);
      let antes = vuelo(o, 0, m);
      for (let h = 0.005; h < 1.2; h += 0.005) {
        const p = vuelo(o, h, m), va = Math.hypot(p.x - antes.x, p.y - antes.y, p.z - antes.z);
        expect(va).toBeLessThan(0.075);
        expect(p.y).toBeGreaterThanOrEqual(0);
        antes = p;
      }
    }
  });

  it("no toca a ninguna otra persona, con todas las salidas, para todos los lugares", () => {
    for (const parada of [false, true]) for (const n of [2, 3, 5, 8, 12, GRANDES, 18, 24, 40, CABEN]) {
      const alto = altoDePersona(n), l = Array.from({ length: n }, (_, i) => sitioDe(i, n, parada));
      let toques = 0;
      for (const sacado of [true, false]) salidas(140, sacado).forEach((o, s) => {
        const id = s % n, m = mano(l[id]!, alto), base = 0.9 * Math.min(0.13, Math.sqrt(0.3 / n));
        for (let h = cuandoLoEngancha(o); h < 1.05; h += 0.02) {
          const p = vuelo(o, h, m), radio = radioEnMano(n) + (base - radioEnMano(n)) * p.tam;
          if (l.some((q, j) => j !== id && p.y < q.y + alto * 1.15 && p.y + 2.8 * radio > q.y && Math.hypot(q.x - p.x, q.z - p.z) < 0.34 * alto + radio)) { toques++; break; }
        }
      });
      expect(toques, `${n} parada ${parada}`).toBe(0);
    }
  });

  it("el tiro sale de la mano y cae en su lugar", () => {
    const m = { x: 0.1, y: 0.3, z: -1.6 }, cae = { x: 0.2, z: 0.1 };
    expect(tiro(0.5, m, cae)).toMatchObject({ ...m, tam: 0 });
    const p = tiro(0, m, cae);
    expect([p.x, p.y, p.z, p.tam]).toEqual([0.2, 0, 0.1, 1]);
  });
});

describe("con varios premios", () => {
  it("vale con dos o más, y menos que personas", () => {
    expect([[1, 12], [2, 12], [11, 12], [12, 12], [2, 2], [2, 3]].map(([k, n]) => terminaConVarios(k!, n!))).toEqual([false, true, true, false, false, true]);
  });

  it("suben del último al primero, el primero siempre a la misma hora, y entran todos en lo que se suma", () => {
    expect(cuandoSuben(1, 12)).toEqual([0.3]);
    for (let k = 2; k <= 13; k++) for (const n of [k + 1, 14, 60]) {
      const antes = cuandoSuben(k, n);
      expect(antes).toHaveLength(k);
      expect(antes[0]).toBe(0.3);
      expect(antes).toEqual([...antes].sort((a, b) => a - b));
      expect(Math.max(...antes)).toBeLessThanOrEqual(0.3 + paraLosGolpes(k) + 1e-9);
      if (k <= 3) for (let i = 1; i < k; i++) expect(antes[i]! - antes[i - 1]!).toBeGreaterThan(SUBE);
    }
    // Más de la mitad: los demás juntos, y después los tres primeros.
    expect(new Set(cuandoSuben(12, 14).slice(3)).size).toBe(1);
  });
});
