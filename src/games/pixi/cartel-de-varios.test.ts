import { describe, expect, it } from "vitest";
import { cuantosSeNombran, planNombres } from "../nombres";
import { altoDeVarios, cartelDeVarios, cartelQueEntre, type CartelDeVarios } from "./cartel-de-varios";
import { LEGIBLE, letraMinima, unidadDePantalla } from "./letra";

/** Lo que mide de ancho, en promedio, la letra más negra del sitio, a ojo sobre las fotos, y un poco más. */
const medir = (s: string, letra: number): number => [...s].length * letra * 0.57;
const PANTALLAS = { compu: [1366, 768], proyector: [1920, 1080], celular: [390, 844], chico: [360, 640], acostado: [844, 390] } as const;
/** Los más chicos: ahí diez nombres enteros no entran. */
const MINIMAS = { angosto: [320, 568], bajo: [568, 320], bajito: [667, 320] } as const;
const CORTOS = ["Ana Paz", "Beto Rojas", "Nora Quispe", "Luz Vargas", "Leo Mamani", "Eva Soliz", "Ivo Choque", "Mia Paz", "Juan Flores", "Rosa Condori"];
/** De 45 letras. */
const LARGO = "María Fernanda Alejandra Gutiérrez Villarroel";

function armar(pantalla: keyof typeof PANTALLAS | keyof typeof MINIMAS, nombres: readonly string[], resto = 0): { c: CartelDeVarios | null; w: number; h: number; k: number; parado: boolean; maximo: number } {
  const [w, h] = { ...PANTALLAS, ...MINIMAS }[pantalla], k = unidadDePantalla(w, h), parado = h > w * 1.1;
  const libre = h - (w <= 520 ? 118 : 106) - (parado ? 110 : 8) * k - 12 * k;
  const maximo = parado ? h - 118 - 60 - 12 * k : libre;
  const c = cartelQueEntre({
    nombres: [...nombres.map((n, i) => ({ texto: `${i + 1}. ${n}`, cara: true })), ...(resto ? [{ texto: `y ${resto} más`, cara: false }] : [])],
    k, pantalla: h, parado, alto: libre, altoMaximo: maximo, titulo: { w: 90 * k, h: 38 * k }, ancho: (alto) => Math.min(w * 0.88, (w - 4 - 12 * k) / 1.08 - 0.04 * alto),
    minima: letraMinima(k), minimaPrimero: letraMinima(k, true), pisoPrimero: LEGIBLE.prinPx, medir,
  }, () => ([2, 1] as const).map((f) => planNombres(nombres).formas.map((x, i) => `${i + 1}. ${x[f]}`)));
  return { c, w, h, k, parado, maximo };
}

describe("el cartel de muchos", () => {
  it("la prueba usa nombres de 45 letras", () => expect([...LARGO]).toHaveLength(45));

  for (const pantalla of Object.keys(PANTALLAS) as (keyof typeof PANTALLAS)[]) {
    it(`de 2 a 10 nombres cortos o de 45 letras entran todos, enteros y a una letra que se lee: ${pantalla}`, () => {
      const mal: string[] = [];
      for (const base of [CORTOS, CORTOS.map(() => LARGO)]) for (let n = 2; n <= 10; n++) {
        const nombres = base.slice(0, n), { c, w, k, maximo } = armar(pantalla, nombres), que = `${n} ${base === CORTOS ? "cortos" : "largos"}`;
        if (!c) {
          mal.push(`${que}: no entran`);
          continue;
        }
        if (c.h > maximo || c.w > w * 0.88 + 0.01) mal.push(`${que}: se sale`);
        if (c.letra < letraMinima(k) - 0.01 || (c.filas[0]?.letra ?? 0) < c.letra - 0.01) mal.push(`${que}: letra ${c.letra}`);
        if (c.filas.map((f) => f.lineas.join(" ")).join("|") !== nombres.map((x, i) => `${i + 1}. ${x}`).join("|")) mal.push(`${que}: cortó un nombre`);
        const cajas = c.filas.map((f) => ({ x: f.x, y: f.y, w: f.nombreEn + Math.max(...f.lineas.map((s) => medir(s, f.letra))), h: f.alto }));
        cajas.forEach((a, i) => {
          if (a.x < -c.w / 2 || a.x + a.w > c.w / 2 || a.y < -c.h / 2 || a.y + a.h > c.h / 2) mal.push(`${que}: el ${i + 1} se sale`);
          cajas.slice(i + 1).forEach((b, j) => {
            if (a.x < b.x + b.w && b.x < a.x + a.w && a.y + 0.01 < b.y + b.h && b.y + 0.01 < a.y + a.h) mal.push(`${que}: el ${i + 1} pisa al ${i + j + 2}`);
          });
        });
      }
      expect(mal).toEqual([]);
    });
  }

  for (const pantalla of Object.keys(MINIMAS) as (keyof typeof MINIMAS)[]) {
    it(`en los celulares más chicos nombra a los mismos que el relator, con el nombre más corto si hace falta: ${pantalla}`, () => {
      const mal: string[] = [];
      for (const [cuales, base] of [["cortos", CORTOS], ["largos", CORTOS.map((n) => `${n} Gutiérrez Villarroel`)]] as const) for (let n = 2; n <= 10; n++) {
        const { c, w, k, maximo } = armar(pantalla, base.slice(0, n));
        if (c?.filas.length !== cuantosSeNombran(n)) mal.push(`${n} ${cuales}: nombra a ${c?.filas.length ?? 0}`);
        else if (c.h > maximo || c.w > w * 0.88 + 0.01 || c.letra < letraMinima(k) - 0.01) mal.push(`${n} ${cuales}: se sale o no se lee`);
      }
      expect(mal).toEqual([]);
    });
  }

  it("el primero va arriba y más grande, y los demás se leen para abajo en cada columna", () => {
    const { c } = armar("compu", CORTOS), filas = c?.filas ?? [];
    expect(filas[0]?.letra).toBeGreaterThan(filas[1]?.letra ?? 0);
    const izquierda = filas.slice(1, 6), derecha = filas.slice(6);
    expect(new Set(izquierda.map((f) => f.x)).size).toBe(1);
    expect(derecha.every((f) => f.x > (izquierda[0]?.x ?? 0))).toBe(true);
    for (const col of [izquierda, derecha]) for (let i = 1; i < col.length; i++) expect(col[i]?.y ?? 0).toBeGreaterThan(col[i - 1]?.y ?? 0);
    expect(derecha[0]?.y).toBe(izquierda[0]?.y);
  });

  it("diez nombres cortos dejan ver el juego, y el lugar que se guarda antes de armarlo es el que ocupa", () => {
    for (const pantalla of ["compu", "proyector", "celular"] as const) for (let n = 5; n <= 10; n++) {
      const { c, h, k, parado } = armar(pantalla, CORTOS.slice(0, n));
      expect(c?.h ?? h).toBeLessThanOrEqual(h * 0.52);
      expect(Math.abs((c?.h ?? 0) - altoDeVarios(n, parado, k, 38 * k))).toBeLessThan(0.03 * h);
    }
  });

  it("con tres nombres largos y cuántos más, el renglón del final va sin cara", () => {
    const { c } = armar("acostado", [LARGO, LARGO, LARGO], 9);
    expect(c?.filas.map((f) => f.cara > 0)).toEqual([true, true, true, false]);
  });
});
