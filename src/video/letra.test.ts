import { describe, expect, it } from "vitest";
import { grafemas } from "../games/nombres";
import { NOMBRES_DIFICILES } from "../games/nombres-dificiles";
import { acomodar, nombresCortos, nombresParaGanar, RENGLON } from "./letra";

/** Una letra de mentira: todas miden lo mismo, algo más de medio renglón. */
const medir = (t: string): number => [...t].length * 0.56;
const lugar = { ancho: 624, max: 148, renglones: 2, alto: 240 };
const entra = (texto: string, a = acomodar(texto, lugar, medir)): boolean =>
  a.lineas.length <= lugar.renglones && a.lineas.every((l) => medir(l) * a.px <= lugar.ancho + 0.01) && a.lineas.length * a.px * RENGLON <= lugar.alto;

describe("un texto en su lugar", () => {
  it("un nombre de 1 a 40 letras entra entero, sin perder ninguna", () => {
    for (let n = 1; n <= 40; n++) for (const nombre of ["M".repeat(n), "Maximiliana del Rosario Choquehuanca Ibáñez".slice(0, n).trim()]) {
      const a = acomodar(nombre, lugar, medir);
      expect(entra(nombre, a), nombre).toBe(true);
      expect(a.lineas.join("").replaceAll(" ", ""), nombre).toBe(nombre.replaceAll(" ", ""));
    }
  });

  it("no parte una palabra si puede achicar un poco la letra", () => {
    expect(acomodar("Gutiérrez Villarroel", lugar, medir).lineas).toEqual(["Gutiérrez", "Villarroel"]);
  });

  it("una palabra larguísima se parte antes que quedar ilegible, y donde tiene guiones", () => {
    const a = acomodar("Maximiliana-del-Rosario-Choquehuancaibañezq", lugar, medir);
    expect(a.lineas).toEqual(["Maximiliana-del-Rosario-", "Choquehuancaibañezq"]);
    expect(acomodar("M".repeat(40), lugar, medir).px).toBeGreaterThan(50);
  });

  it("si se dice hasta qué tamaño se lee, se achica hasta ahí antes de partir una palabra", () => {
    const cierre = { ancho: 360, max: 92, renglones: 3, alto: 230 };
    expect(acomodar("Maximiliano", cierre, medir).lineas).toHaveLength(2);
    for (const n of ["Maximiliano", "Maximiliano Choquehuanca", "Wenceslao Huanca"]) {
      const a = acomodar(n, { ...cierre, entera: 40 }, medir);
      expect(a.lineas, n).toEqual(n.split(" "));
      expect(a.px, n).toBeGreaterThanOrEqual(40);
    }
    // Una que ni a ese tamaño entra se parte, como siempre.
    expect(acomodar("M".repeat(24), { ...cierre, entera: 40 }, medir)).toEqual(acomodar("M".repeat(24), cierre, medir));
  });

  it("no deja una palabra sola abajo", () => {
    expect(acomodar("Fiesta de fin de año", { ancho: 620, max: 76, renglones: 2 }, medir).lineas).toEqual(["Fiesta de", "fin de año"]);
  });

  it("no se rompe sin texto ni con emojis de varias piezas", () => {
    expect(acomodar("", lugar, medir).lineas).toEqual([]);
    const familia = "👨‍👩‍👧‍👦".repeat(30), a = acomodar(familia, { ...lugar, renglones: 3 }, medir);
    expect(a.lineas.join("")).toBe(familia);
    for (const l of a.lineas) expect(l.startsWith("\u200d") || l.endsWith("\u200d")).toBe(false);
  });
});

describe("el nombre de quien ganó", () => {
  it("va entero y, si son varios y es largo, su primer nombre y su primer apellido", () => {
    const lista = ["Ana Quispe", "María Fernanda Gutiérrez Villarroel", "Lucía Rojas Cruz"];
    expect(nombresParaGanar(lista, [1])).toEqual(["María Fernanda Gutiérrez Villarroel"]);
    expect(nombresParaGanar(lista, [1, 0])).toEqual(["María Gutiérrez", "Ana Quispe"]);
    expect(nombresParaGanar(lista, [2])).toEqual(["Lucía Rojas Cruz"]);
    expect(nombresParaGanar(lista, [2, 0, 1])).toEqual(["Lucía Rojas", "Ana Quispe", "María Gutiérrez"]);
  });

  it("con dos ganadores, un nombre con dos nombres y dos apellidos va entero", () => {
    const lista = ["Nora Beatriz Rojas Medina", "Ana Quispe", "Lucía Fernanda Condori Mamani"];
    expect(lista[0]).toHaveLength(25);
    expect(nombresParaGanar(lista, [0, 1])).toEqual(["Nora Beatriz Rojas Medina", "Ana Quispe"]);
    expect(nombresParaGanar(lista, [2, 0])).toEqual(["Lucía Fernanda Condori Mamani", "Nora Beatriz Rojas Medina"]);
    // Y con dos, en la carta más angosta del cierre, se lee.
    expect(acomodar("Lucía Fernanda Condori Mamani", { ancho: 460, max: 44, renglones: 2 }, medir).px).toBeGreaterThanOrEqual(30);
  });

  it("los nombres difíciles nunca quedan vacíos ni se salen", () => {
    const lista = NOMBRES_DIFICILES.map(([n]) => n), todos = lista.map((_, i) => i);
    nombresParaGanar(lista, todos).forEach((n, i) => {
      if (lista[i]?.trim()) expect(n.length, lista[i]).toBeGreaterThan(0);
      expect(entra(n), n).toBe(true);
    });
    // Cuando gana una sola persona va entero, también en el lugar más angosto del cierre, y se lee.
    const cierre = { ancho: 360, max: 92, renglones: 3, alto: 230 };
    for (const i of todos) {
      const [n = ""] = nombresParaGanar(lista, [i]), a = acomodar(n, cierre, medir);
      expect(a.px, n).toBeGreaterThanOrEqual(26);
      expect(a.lineas.every((l) => medir(l) * a.px <= cierre.ancho + 0.01), n).toBe(true);
    }
    const cortos = nombresCortos([...lista, "M".repeat(40)]);
    for (const n of cortos) expect(grafemas(n).length, n).toBeLessThanOrEqual(20);
  });
});
