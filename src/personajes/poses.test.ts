import { describe, expect, it } from "vitest";
import { clave } from "./clave";
import { armar, grilla, LUGAR, medidas, PIEZAS, posar, type Eleccion, type Grilla, type Nivel } from "./figuras";
import type { Pose } from "./piezas";

const una = <T>(lista: readonly T[]): T => lista[0] as T;
const BASE: Eleccion = {
  cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), suelto: "nada", tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda",
};
const NIVELES: readonly Nivel[] = ["chico", "grande"];
const ARRIBA: Pose = { sube: 1 };
const texto = (g: Grilla): string => g.map((fila) => fila.join("")).join("\n");

/** Todas las mezclas de cabeza, pelo y ropa, con la pose y el lado repartidos. */
function* mezclas(): Generator<Eleccion> {
  let i = 0;
  for (const cabeza of PIEZAS.cabezas) for (const pelo of PIEZAS.pelos) for (const cuerpo of PIEZAS.cuerpos) {
    yield { ...BASE, cabeza, pelo, cuerpo, pose: PIEZAS.poses[i % 3] ?? "quieta", lado: PIEZAS.lados[i % 2] ?? "izquierda", tonoCuerpo: PIEZAS.tonos[(i >> 1) % 2] ?? "claro" };
    i++;
  }
}

/** Las celdas a las que se llega desde el medio de la última fila. Tocarse en la punta alcanza. */
function unidas(g: Grilla): number {
  const W = g[0]?.length ?? 0, vistas = new Set<number>(), cola: number[] = [];
  const mira = (x: number, y: number): void => {
    if (x < 0 || x >= W || !g[y]?.[x] || vistas.has(y * W + x)) return;
    vistas.add(y * W + x);
    cola.push(y * W + x);
  };
  mira(W / 2, g.length - 1);
  for (let i = cola.pop(); i !== undefined; i = cola.pop()) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) mira((i % W) + a, Math.floor(i / W) + b);
  return vistas.size;
}

describe("los brazos", () => {
  it.each(NIVELES)("con las manos arriba, la persona es una sola pieza con cualquier mezcla (%s)", (nivel) => {
    const mal: string[] = [];
    for (const e of mezclas()) {
      const g = posar(e, nivel, ARRIBA);
      if (unidas(g) !== g.flat().filter(Boolean).length) mal.push([e.cabeza, e.pelo, e.cuerpo, e.pose].join(" "));
    }
    expect(mal).toEqual([]);
  });

  it.each(NIVELES)("las manos llegan arriba de la cabeza, una a cada lado, y el medio queda libre para lo que sostienen (%s)", (nivel) => {
    const { x, y, lado } = LUGAR[nivel], { ancho, alto } = medidas(nivel, ARRIBA);
    expect([x + lado / 2, y > 0, y + lado < alto - medidas(nivel).alto + 1]).toEqual([ancho / 2, true, true]);
    for (const e of mezclas()) {
      const g = posar(e, nivel, ARRIBA), sobreLaCabeza = g.slice(0, alto - medidas(nivel).alto);
      const pintadas = (desde: number, hasta: number): number => sobreLaCabeza.reduce((n, fila) => n + fila.slice(desde, hasta).filter(Boolean).length, 0);
      expect(pintadas(0, x + lado / 4)).toBeGreaterThan(nivel === "grande" ? 60 : 4);
      // Las dos manos son la misma dada vuelta. Lo que cambia unas celdas es cómo se juntan con el pelo de cada lado.
      expect(Math.abs(pintadas(x + (3 * lado) / 4, ancho) - pintadas(0, x + lado / 4))).toBeLessThanOrEqual(12);
      expect(g.slice(0, y + lado).every((fila) => fila.slice(x + lado / 4, x + (3 * lado) / 4).every((v) => v === 0))).toBe(true);
    }
  });

  it("el lugar se apoya en los pulgares", () => {
    for (const nivel of NIVELES) {
      const g = posar(BASE, nivel, ARRIBA), { x, y, lado } = LUGAR[nivel], apoyo = g[y + lado] ?? [];
      expect(apoyo.slice(x, x + lado / 2).some(Boolean), nivel).toBe(true);
      expect(apoyo.slice(x + lado / 2, x + lado).some(Boolean), nivel).toBe(true);
    }
  });

  it("nunca es un poste: el codo queda más afuera que el hombro y que la mano", () => {
    const g = posar(BASE, "grande", ARRIBA), primera = (fila: number): number => (g[fila] ?? []).findIndex(Boolean), hombro = primera(g.length - 1);
    const codo = Math.min(...Array.from({ length: 30 }, (_, i) => primera(50 + i)).filter((x) => x >= 0)), mano = primera(LUGAR.grande.y + LUGAR.grande.lado);
    expect(codo).toBeLessThan(hombro - 8);
    expect(codo).toBeLessThan(mano - 5);
  });

  it("la mano tiene cuatro dedos, separados por una línea, y el pulgar para adentro", () => {
    const g = posar(BASE, "grande", ARRIBA), filas = g.slice(20, 40).map((fila) => fila.slice(0, 38));
    /** Cuántos tramos de piel, separados por la línea o por nada, tiene una fila. */
    const tramos = (fila: readonly number[]): number => fila.filter((v, i) => v === 1 && fila[i - 1] !== 1).length;
    expect(Math.max(...filas.map(tramos))).toBe(4);
    const dedos = filas.findIndex((fila) => tramos(fila) === 4), ultima = (fila: readonly number[] = []): number => fila.lastIndexOf(1);
    expect(Math.max(...filas.slice(dedos, dedos + 6).map(ultima))).toBeGreaterThan(ultima(filas[dedos]) + 2);
  });

  it("los gorros y el pelo tapan el brazo y nunca la cara: la mano solo pasa por arriba", () => {
    // La cara, de los ojos al mentón, es la misma con los brazos arriba y riéndose con los brazos abajo.
    for (const e of mezclas()) {
      const g = posar(e, "grande", ARRIBA), quieta = armar(e, "grande", "rie"), arriba = g.length - quieta.length, lado = ((g[0]?.length ?? 0) - 48) / 2;
      for (let y = 14; y < 30; y++) expect(g[y + arriba]?.slice(lado + 16, lado + 32)).toEqual(quieta[y]?.slice(16, 32));
    }
  });

  it("los brazos suben de a poco, sin salirse del marco, y con los brazos abajo es la figura quieta", () => {
    const manos = [0.05, 0.18, 0.45, 0.75, 1].map((sube) => posar(BASE, "grande", { sube }).findIndex((fila) => fila.slice(0, 20).some(Boolean)));
    expect([...manos].sort((a, b) => b - a)).toEqual(manos);
    expect(new Set(manos).size).toBe(manos.length);
    const abajo = posar(BASE, "grande", { sube: 0, cara: "sorpresa" }), quieta = armar(BASE, "grande", "sorpresa");
    expect(abajo.slice(-54).map((fila) => fila.slice(14, -14))).toEqual(quieta);
    expect(abajo.flat().filter(Boolean)).toHaveLength(quieta.flat().filter(Boolean).length);
    for (const raro of [-3, 7]) expect(texto(posar(BASE, "grande", { sube: raro }))).toBe(texto(posar(BASE, "grande", { sube: raro < 0 ? 0 : 1 })));
  });

  it("la chica tiene tres alturas de brazos, para la ola", () => {
    const alturas = [0, 0.5, 1].map((sube) => posar(BASE, "chico", { sube })), mano = (g: Grilla): number => g.findIndex((fila) => fila[1]);
    expect(new Set(Array.from({ length: 21 }, (_, i) => texto(posar(BASE, "chico", { sube: i / 20 })))).size).toBe(3);
    const [abajo = 0, medio = 0, arriba = 0] = alturas.map(mano);
    expect(abajo).toBeGreaterThan(medio);
    expect(medio).toBeGreaterThan(arriba);
  });

  it("quien mira hacia el otro lado es la misma figura dada vuelta, con los brazos y la luz", () => {
    for (const nivel of NIVELES) expect(posar({ ...BASE, lado: "derecha" }, nivel, ARRIBA)).toEqual(posar(BASE, nivel, ARRIBA).map((fila) => [...fila].reverse()));
  });

  it("el gesto de ganar es la pose con las manos arriba, riéndose", () => {
    const k = clave("Ana Lucía Quispe Rojas");
    for (const nivel of NIVELES) {
      expect(grilla(k, nivel, "gana")).toEqual(grilla(k, nivel, { sube: 1, cara: "rie" }));
      expect(grilla(k, nivel, "gana")).not.toEqual(grilla(k, nivel, { sube: 1, cara: "sorpresa" }));
    }
  });
});
