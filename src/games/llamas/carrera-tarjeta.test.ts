import { describe, expect, it } from "vitest";
import { planNombres } from "../nombres";
import { nombresDe } from "./carrera-prueba";
import { INTERLINEA, partirEnDos, tarjetaApaisada, tarjetaRetrato } from "./carrera-tarjeta";
import { NOMBRES_DIFICILES } from "../nombres-dificiles";

/**
 * La tarjeta de nombres del celular: el 25 % de la pantalla como mucho (sección 4 de la dirección). El ancho de un texto se aproxima con
 * 0,56 veces el tamaño de letra por carácter (la letra negrita de la carrera mide eso en promedio); `medir-escala-carrera` lo comprueba
 * con la letra de verdad.
 */

/** Las dos formas que le llegan a la tarjeta: con el apellido y con la inicial. */
const conApellido = (nombres: string[]): string[] => planNombres(nombres).formas.map((f) => f[2]);
const conInicial = (nombres: string[]): string[] => planNombres(nombres).formas.map((f) => f[1]);
const medir = (s: string, px: number): number => s.length * px * 0.56;
const PANTALLAS = [
  { w: 390, h: 844, u: 0.929 },
  { w: 414, h: 896, u: 0.987 },
  { w: 393, h: 852, u: 0.936 },
];

const tarjeta = (n: number, p: (typeof PANTALLAS)[number]) => {
  const nombres = nombresDe(n);
  return tarjetaRetrato({ textos: conApellido(nombres), cortos: conInicial(nombres), medir, w: p.w, h: p.h, u: p.u, pxNominal: 17.6, pxMinimo: 16 });
};

describe("la tarjeta de nombres en un celular parado", () => {
  for (const p of PANTALLAS) {
    for (const n of [2, 5, 8, 12, 15, 18, 24, 30]) {
      it(`${p.w}x${p.h}, ${n} nombres: ocupa el 25 % de la pantalla o menos y entra a lo ancho`, () => {
        const d = tarjeta(n, p);
        expect(d.parte).toBeLessThanOrEqual(0.25);
        expect(d.w).toBeLessThanOrEqual(p.w * 0.97);
        // El tamaño que dice es el área de verdad.
        expect(d.parte).toBeCloseTo((d.w * d.h) / (p.w * p.h), 9);
      });
    }
  }

  it("en un celular chico no se mete debajo del relato: con diecisiete personas va en dos columnas", () => {
    const nombres = nombresDe(17), p = { w: 320, h: 568, u: 568 / 900 };
    const entrada = { textos: conApellido(nombres), cortos: conInicial(nombres), medir, ...p, pxNominal: 16, pxMinimo: 16 };
    // Sin decirle hasta dónde puede bajar, una sola columna: la que menos ocupa.
    expect(tarjetaRetrato(entrada).cols).toBe(1);
    for (const alto of [330, 300, 260]) {
      const d = tarjetaRetrato({ ...entrada, alto });
      expect(d.h, String(alto)).toBeLessThanOrEqual(alto);
      expect(d.cols, String(alto)).toBeGreaterThan(1);
      expect(d.w, String(alto)).toBeLessThanOrEqual(p.w * 0.97);
    }
    // Con la letra grande del teléfono queda menos alto, y con más gente también entra: los renglones se juntan antes de taparse.
    for (const [n, alto] of [[22, 186], [26, 186], [30, 236]] as const) {
      const ns = nombresDe(n), holgada = { textos: conApellido(ns), cortos: conInicial(ns), medir, ...p, pxNominal: 16, pxMinimo: 16 };
      const d = tarjetaRetrato({ ...holgada, alto }), dice = `${n} en ${alto}`;
      expect(d.h, dice).toBeLessThanOrEqual(alto);
      expect(d.px, dice).toBe(16);
      expect(d.lineaH, dice).toBeGreaterThan(d.px * 1.15);
      expect(d.rotulos, dice).toHaveLength(n);
    }
    // Donde sobra alto, los de siempre.
    expect(tarjetaRetrato({ ...entrada, alto: 400 }).lineaH).toBeCloseTo(16 * 1.4, 9);
    // Si no hay forma de que entre, igual hay una tarjeta.
    expect(tarjetaRetrato({ ...entrada, alto: 40 }).rotulos.every(Boolean)).toBe(true);
  });

  it("la letra nunca baja de la mínima que se lee, ni sube de la de siempre", () => {
    for (const p of PANTALLAS) for (const n of [2, 8, 18, 30]) {
      const d = tarjeta(n, p);
      expect(d.px).toBeGreaterThanOrEqual(16 - 1e-9);
      expect(d.px).toBeLessThanOrEqual(17.6 + 1e-9);
    }
  });

  it("con pocos nombres van con el apellido; solo con muchos pasan todos a la inicial", () => {
    expect(tarjeta(8, PANTALLAS[0] as (typeof PANTALLAS)[number]).corto).toBe(false);
    expect(tarjeta(18, PANTALLAS[0] as (typeof PANTALLAS)[number]).corto).toBe(false);
    expect(tarjeta(30, PANTALLAS[0] as (typeof PANTALLAS)[number]).corto).toBe(true);
  });

  it("cada columna lleva los renglones que le tocan y entran todos los nombres", () => {
    for (const n of [2, 5, 8, 12, 15, 18, 30]) {
      const d = tarjeta(n, PANTALLAS[0] as (typeof PANTALLAS)[number]);
      expect(d.cols * d.filas).toBeGreaterThanOrEqual(n);
      expect(d.cols * d.filas - n).toBeLessThan(d.filas);
      expect(d.anchoCol).toHaveLength(d.cols);
      expect(d.renglones).toHaveLength(n);
    }
  });

  it("un nombre más ancho que su columna se parte en dos renglones por el espacio del medio", () => {
    expect(partirEnDos("Fernanda Gutiérrez Pérez")).toEqual(["Fernanda", "Gutiérrez Pérez"]);
    expect(partirEnDos("Ana")).toEqual(["Ana"]);
    expect(partirEnDos("Juan de la Vega")).toEqual(["Juan", "de la Vega"]);
    const textos = ["María Fernanda Quispe Mamani Condori", "Ana"];
    const d = tarjetaRetrato({ textos, cortos: ["María Q.", "Ana"], medir, w: 390, h: 844, u: 0.929, pxNominal: 17.6, pxMinimo: 16 });
    expect(d.renglones).toEqual([2, 1]);
  });

  it("cada nombre se dibuja con el texto que midió el diseño: entero, o partido en dos renglones", () => {
    for (const n of [5, 18, 30]) {
      const textos = conApellido(nombresDe(n)), cortos = conInicial(nombresDe(n));
      const d = tarjetaRetrato({ textos, cortos, medir, w: 390, h: 844, u: 0.929, pxNominal: 17.6, pxMinimo: 16 });
      const usados = d.corto ? cortos : textos;
      expect(d.rotulos).toHaveLength(n);
      d.rotulos.forEach((r, j) => {
        expect(r.split("\n"), `nombre ${j}`).toHaveLength(d.renglones[j] as number);
        expect(r.replace(/\n/g, " "), `nombre ${j}`).toBe(usados[j]);
      });
    }
  });

  it("es una función de los nombres y de la pantalla: dos veces da lo mismo", () => {
    expect(tarjeta(18, PANTALLAS[0] as (typeof PANTALLAS)[number])).toEqual(tarjeta(18, PANTALLAS[0] as (typeof PANTALLAS)[number]));
  });
});

describe("un nombre que no entra ni partido en dos: la tarjeta no falla y todo cabe en la pantalla", () => {
  const chicas = [
    { w: 320, h: 568, u: 0.622 },
    { w: 390, h: 844, u: 0.929 },
  ];
  const otros = (n: number): string[] => nombresDe(n);
  const armar = (textos: string[], p: (typeof chicas)[number], cortos: string[] = conInicial(textos)) =>
    tarjetaRetrato({ textos, cortos, medir, w: p.w, h: p.h, u: p.u, pxNominal: 17.6, pxMinimo: 16 });

  /** Lo que mide de ancho el renglón más largo de un nombre, según el texto que el diseño dibuja. */
  const anchoDe = (r: string, px: number): number => Math.max(...r.split("\n").map((l) => medir(l, px)));

  for (const largo of [45, 80, 300]) {
    for (const p of chicas) {
      it(`${p.w}x${p.h}: un nombre de una sola palabra de ${largo} letras, solo y entre otros 8 y 30 nombres`, () => {
        const palabra = "Wolfeschlegelsteinhausenbergerdorff".repeat(Math.ceil(largo / 35)).slice(0, largo);
        expect(palabra).toHaveLength(largo);
        expect(palabra).not.toContain(" ");
        for (const otrosN of [0, 8, 30]) {
          const textos = otros(otrosN);
          const lugar = Math.floor(textos.length / 2);
          textos.splice(lugar, 0, palabra);
          const d = armar(textos, p);
          const donde = `${otrosN} nombres más`;
          // Entra a lo ancho de la pantalla, con todos sus renglones, y la tarjeta es una forma sana.
          expect(d.rotulos, donde).toHaveLength(textos.length);
          expect(d.w, donde).toBeLessThanOrEqual(p.w * 0.97);
          expect(Number.isFinite(d.h) && d.h > 0, donde).toBe(true);
          expect(d.parte, donde).toBeCloseTo((d.w * d.h) / (p.w * p.h), 9);
          // El nombre largo va entero, en los renglones que haga falta, y cada renglón de cada nombre entra en su columna.
          expect((d.rotulos[lugar] as string).replace(/-?\n/g, ""), donde).toBe(palabra);
          expect(d.renglones[lugar], donde).toBeGreaterThan(1);
          d.rotulos.forEach((r, j) => {
            const c = Math.floor(j / d.filas);
            expect(anchoDe(r, d.px), `${donde}: nombre ${j} (${r.length} caracteres)`).toBeLessThanOrEqual((d.anchoCol[c] as number) + 1e-6);
            expect(d.renglones[j], `${donde}: nombre ${j}`).toBe(r.split("\n").length);
          });
        }
      });
    }
  }

  it("una palabra larguísima se parte por sílabas sin perder ninguna letra, nunca con puntos suspensivos, y los demás quedan como estaban", () => {
    const p = chicas[0] as (typeof chicas)[number];
    for (const larga of ["Maximilianodelosremediosdelacandelaria", "Supercalifragilisticoespialidosoincreiblementelargoparaunatarjeta"]) {
      const d = armar([larga, "Ana", "Luis Pérez"], p);
      expect((d.rotulos[0] as string).replace(/-?\n/g, "")).toBe(larga);
      expect(d.rotulos.join("")).not.toContain("…");
      expect(d.rotulos.slice(1)).toEqual(["Ana", "Luis Pérez"]);
    }
  });

  it("si es lo único que hay, también entra", () => {
    for (const p of chicas) {
      const d = armar(["Z".repeat(200)], p);
      expect(d.rotulos).toHaveLength(1);
      expect(d.w).toBeLessThanOrEqual(p.w * 0.97);
      expect((d.rotulos[0] as string).replace(/-?\n/g, "")).toBe("Z".repeat(200));
    }
  });

  it("los nombres de siempre no se parten por las letras", () => {
    for (const p of chicas) for (const n of [2, 8, 18, 30]) {
      const textos = conApellido(otros(n));
      const d = armar(textos, p);
      const usados = d.corto ? conInicial(textos) : textos;
      d.rotulos.forEach((r, j) => expect(r.replace(/\n/g, " "), `${p.w}: nombre ${j}`).toBe(usados[j]));
    }
  });
});

describe("la tarjeta en una pantalla apaisada", () => {
  const dificiles = NOMBRES_DIFICILES.map(([nm]) => nm);
  // A un costado (las tandas, y hasta doce personas) y en el centro (hasta treinta), en un proyector, una laptop y un celular girado.
  const AREAS = [
    { w: 423, h: 560, hueco: 17.5, px: 23.8, min: 23.4 },
    { w: 572, h: 690, hueco: 21, px: 28.5, min: 28.1 },
    { w: 1324, h: 560, hueco: 17.5, px: 23.8, min: 23.4 },
    { w: 263, h: 160, hueco: 7.6, px: 16, min: 16 },
  ];
  for (const a of AREAS) {
    for (const [cual, lista] of [["los de siempre", nombresDe(25)], ["veinte difíciles", dificiles.slice(0, 20)], ["los otros veinte", dificiles.slice(20)], ["doce", dificiles.slice(0, 12)]] as const) {
      it(`${a.w} por ${a.h}, ${cual}: cada renglón entra en su columna, ninguno a menos de la letra que se lee`, () => {
        const d = tarjetaApaisada({ textos: conApellido([...lista]), cortos: conInicial([...lista]), medir, w: a.w, h: a.h, hueco: a.hueco, pxNominal: a.px, pxMinimo: a.min });
        expect(d.lineas).toHaveLength(lista.length);
        expect(d.px).toBeGreaterThanOrEqual(a.min - 1e-9);
        expect(d.cols * d.anchoCol + (d.cols - 1) * a.hueco).toBeLessThanOrEqual(a.w + 1e-6);
        for (const l of d.lineas.flat()) {
          expect(medir(l, d.px), l).toBeLessThanOrEqual(d.anchoCol + 1e-6);
          expect(l).not.toContain("…");
        }
        // En el celular girado veinte nombres no entran a la letra que se lee: ahí la tarjeta es la más baja que se pudo armar.
        if (a.h > 200) for (let c = 0; c < d.cols; c++) {
          const renglones = d.lineas.slice(c * d.filas, (c + 1) * d.filas).reduce((s, l) => s + l.length, 0);
          expect(renglones * d.px * INTERLINEA).toBeLessThanOrEqual(a.h + 1e-6);
        }
      });
    }
  }
  it("uno larguísimo va en tres renglones y no baja a los demás a la inicial", () => {
    const lista = [...nombresDe(15), "Compañía Distribuidora Pérez"];
    const d = tarjetaApaisada({ textos: conApellido(lista), cortos: conInicial(lista), medir, w: 400, h: 560, hueco: 17.5, pxNominal: 23.8, pxMinimo: 23.4 });
    expect(d.lineas.flat().some((l) => /\p{Lu}\.$/u.test(l))).toBe(false);
  });
});
