import { describe, expect, it } from "vitest";
import { ACORDES } from "../sonidos/carrera";
import { alNivel, armarParte, calculada, cuerda, semitonosDe, sumar, type Muestra, type Paleta } from "./grabar";
import { FRASES_SUAVES, FRECUENCIA, golpeDe, golpesQueHay, gradosDe, GRADOS, MUESTRAS_POR_PULSO, PARTES, PASOS_POR_COMPAS, toquecito, vocesUsadas, type Voz } from "./pieza";

/** Una paleta de mentira: lo calculado de verdad, y lo de la banda, un golpe corto con su cola. */
const golpe = (): Muestra => {
  const y = Float32Array.from({ length: Math.round(FRECUENCIA * 0.4) }, (_, i) => 0.2 * Math.exp(-i / 2000) * Math.sin(i / 9));
  return [y, y];
};
const paleta: Paleta = new Map(vocesUsadas().map((v): [Voz, Muestra] => [v, calculada(v) ?? golpe()]));
const db = (x: Float32Array): number => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length + 1e-12);

describe("la pieza que acompaña", () => {
  it("todas las notas caen en su compás y en la escala de los juegos", () => {
    for (const [nombre, p] of [...Object.entries(PARTES), ...FRASES_SUAVES.map((f, i): [string, typeof f] => [`frase ${i}`, f])]) {
      expect(p.notas.length, nombre).toBeGreaterThan(4);
      for (const n of p.notas) {
        expect(Number.isInteger(n.paso) && n.paso >= 0 && n.paso < p.compases * PASOS_POR_COMPAS, `${nombre} ${n.voz} en ${n.paso}`).toBe(true);
        const [que, uno] = n.voz.split("-");
        if (que === "cana") expect(GRADOS as readonly number[], n.voz).toContain(Number(uno));
        if (que === "charango" || que === "bajo") expect(Object.keys(ACORDES)).toContain(uno);
      }
    }
    for (let g = 0; g < 12; g++) expect([0, 3, 5, 7, 10]).toContain(semitonosDe(g) % 12);
  });

  it("la cuerda punteada queda afinada: a menos de ocho centésimas de semitono", () => {
    for (const g of [0, 3, 5, 8]) {
      const y = cuerda(g), f = 440 * 2 ** ((semitonosDe(g) - 12) / 12), desde = 4000, n = 12_000;
      const fuerza = (hz: number): number => {
        let a = 0, b = 0;
        for (let i = 0; i < n; i++) {
          const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n), x = (y[desde + i] ?? 0) * w;
          a += x * Math.cos((2 * Math.PI * hz * i) / FRECUENCIA);
          b += x * Math.sin((2 * Math.PI * hz * i) / FRECUENCIA);
        }
        return a * a + b * b;
      };
      let mejor = 0, cuanto = -1;
      for (let c = -40; c <= 40; c += 1) {
        const v = fuerza(f * 2 ** (c / 1200));
        if (v > cuanto) [mejor, cuanto] = [c, v];
      }
      expect(Math.abs(mejor), `grado ${g}: ${mejor} centésimas`).toBeLessThanOrEqual(8);
    }
  });

  it("los bucles miden justo sus compases, y no tienen un hueco ni en la unión", async () => {
    for (const [nombre, p] of Object.entries(PARTES)) {
      const t = await armarParte(p, paleta, true), n = t.izquierda.length;
      expect(n).toBe(p.compases * 2 * MUESTRAS_POR_PULSO);
      if (nombre === "arriba") continue;
      // Ventanas de 300 ms, dando la vuelta: ninguna queda en silencio.
      const v = Math.round(FRECUENCIA * 0.3), doble = new Float32Array(n + v);
      doble.set(t.izquierda);
      doble.set(t.izquierda.subarray(0, v), n);
      let menos = 0;
      for (let i = 0; i + v <= doble.length; i += v / 4) menos = Math.min(menos, db(doble.subarray(i, i + v)));
      expect(menos, `${nombre}: la ventana más baja`).toBeGreaterThan(-62);
    }
  }, 30_000);

  it("en los cortes de la espera lo de arriba también para, en todas las vueltas", () => {
    const { espera, arriba } = PARTES, desde = espera.vuelveA ?? 0, vuelta = espera.compases - desde;
    // Un corte es un compás de la espera sin bombo después del uno, contestado por las palmas.
    const corta = (c: number): boolean => espera.notas.filter((n) => Math.floor(n.paso / 8) === c && n.voz.startsWith("charango")).length === 1;
    let cortes = 0;
    for (let c = 0; c < 32 + 4 * vuelta; c++) {
      if (!corta(c < espera.compases ? c : desde + ((c - desde) % vuelta))) continue;
      cortes++;
      const suyo = arriba.notas.filter((n) => Math.floor(n.paso / 8) === c % arriba.compases);
      expect(suyo.filter((n) => n.voz === "kick").map((n) => n.paso % 8), `compás ${c}`).toEqual([0]);
      expect(suyo.some((n) => n.voz === "chaj"), `compás ${c}`).toBe(false);
    }
    expect(cortes).toBe(10);
  });

  it("cada parte queda a su nivel y sin picos que raspen", async () => {
    for (const p of Object.values(PARTES)) {
      const t = await armarParte(p, paleta, true);
      expect(Math.abs(db(t.izquierda) - p.nivel)).toBeLessThan(2.5);
      expect(t.izquierda.reduce((m, x) => Math.max(m, Math.abs(x)), 0)).toBeLessThan(0.7);
    }
  }, 30_000);

  it("la cola de la última nota sigue al principio del bucle", () => {
    const en = { izquierda: new Float32Array(8 * 6546 / 2), derecha: new Float32Array(8 * 6546 / 2) };
    sumar([{ paso: 7, voz: "bombo", v: 1 }], paleta, en, true);
    expect(Math.abs(en.izquierda[500] ?? 0)).toBeGreaterThan(0);
    expect(alNivel({ izquierda: new Float32Array(4), derecha: new Float32Array(4) }, -20).izquierda[0]).toBe(0);
  });

  it("cada persona que gana suena distinta de la anterior, y cada toquecito también", () => {
    const grabados = golpesQueHay(10).map((g) => `${g.grado}${g.platillo}`);
    for (let n = 1; n <= 10; n++) {
      const g = gradosDe(n), notas = g.map((x) => x.grado);
      expect(g).toHaveLength(n);
      // Cada una más arriba que la de antes, sin repetir ninguna.
      for (let i = 1; i < n; i++) expect(notas[i], `${n} personas`).toBeGreaterThan(notas[i - 1] as number);
      for (const x of g.slice(1)) expect(grabados, `${n} personas`).toContain(`${x.grado}${x.platillo}`);
      // Con muchas, la nota más alta es la de la última, y el platillo suena una sola vez.
      if (n > 4) expect([notas.at(-1), g.filter((x) => x.platillo).length, g.at(-1)?.platillo]).toEqual([GRADOS.at(-1), 1, true]);
      for (const x of g) expect(golpeDe(x).notas.some((k) => k.voz === "platillo")).toBe(x.platillo);
    }
    for (let i = 1; i < 6; i++) expect(toquecito("persona", i)[0]?.voz).not.toBe(toquecito("persona", i - 1)[0]?.voz);
  });
});
