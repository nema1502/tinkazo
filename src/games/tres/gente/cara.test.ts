import { describe, expect, it } from "vitest";
import { clave } from "../../../personajes/clave";
import { CARAS, NOMBRES } from "../../../personajes/dibujos";
import { elegir, PIEZAS } from "../../../personajes/motor";
import { elegirMuneco } from "./a-medida";
import { craneo, gestos, moldearCabeza } from "./cabeza";
import { moldearLentes, moldearRasgo, moldearRasgosFijos } from "./cara";
import { HUESO } from "./cosas";
import { alFrente, Taller, type Nivel } from "./malla";
import { moldearPelo } from "./pelos";

const NIVELES = [0, 1, 2] as const, OJOS = NOMBRES.ojos!.split(" "), BOCAS = [...NOMBRES.bocas!.split(" "), "triste", "redonda"];
const moldea = (nivel: Nivel, hace: (t: Taller) => void): Taller => { const t = new Taller(nivel); hace(t); return t; };
const puntos = (t: Taller, solo: (hueso: number) => boolean = () => true): [number, number, number][] => Array.from({ length: t.pos.length / 3 }, (_, i): [number, number, number] => [t.pos[3 * i]!, t.pos[3 * i + 1]!, t.pos[3 * i + 2]!]).filter((_, i) => solo(t.dat[4 * i]!));

describe("la cara de la gente en 3D", () => {
  it.each(NIVELES)("cada par de ojos y cada boca de la lista tiene su forma, y ninguna se repite (distancia %i)", (nivel) => {
    const s = craneo("suave");
    for (const [deOjos, cuales] of [[true, [...OJOS, "serenos"]], [false, BOCAS]] as const) {
      const formas = new Map<string, string>();
      for (const cual of new Set(cuales)) {
        const t = moldea(nivel, (x) => moldearRasgo(x, s, deOjos, cual, ""));
        expect(t.idx.length / 3, cual).toBeGreaterThan(6);
        const forma = t.pos.map((x) => x.toFixed(2)).join();
        expect(formas.get(forma), `${cual} es igual a otra`).toBeUndefined();
        formas.set(forma, cual);
        // Por su nombre o por su lugar en la lista es la misma.
        const lugar = NOMBRES[deOjos ? "ojos" : "bocas"]!.split(" ").indexOf(cual);
        if (lugar >= 0) expect(moldea(nivel, (x) => moldearRasgo(x, s, deOjos, String(lugar), "")).pos).toEqual(t.pos);
      }
    }
  });

  it("cada cara de la lista tiene ojos y boca para todos sus gestos", () => {
    for (const cara of PIEZAS.caras) for (const fino of [true, false]) {
      const { piezas, ojos, bocas } = gestos(cara, fino);
      // Los de unos lentes de sol no se ven: esa cara no lleva ojos.
      for (const h of CARAS[cara]!.startsWith(" ") ? bocas : [...ojos, ...bocas]) expect(piezas.get(h), `${cara} ${h}`).toBeTruthy();
    }
  });

  it("las pestañas largas van solo cuando el nombre se lee de mujer sin dudas", () => {
    const con = (n: string): boolean => elegirMuneco(clave(n)!).suma.includes("pestañas");
    const apellidos = ["Rojas", "Quispe", "Vargas", "Mamani", "Flores", "Arce", "Suárez", "Condori", "Peña", "Torrez", "Villca", "Choque"];
    for (const a of apellidos) for (const n of ["Carlos", "Miguel", "Jorge", "Alex", "Equipo", "Cruz", "Noa", "Sasha", "Mesa 4 y", "x9_"]) expect(con(`${n} ${a}`), `${n} ${a}`).toBe(false);
    expect(apellidos.filter((a) => con(`Ana ${a}`) || con(`María ${a}`)).length).toBeGreaterThan(3);
    const uno = moldea(0, (t) => moldearRasgo(t, craneo("suave"), true, "abiertos", "pestañas")), otro = moldea(0, (t) => moldearRasgo(t, craneo("suave"), true, "abiertos", ""));
    expect(uno.idx.length).toBeGreaterThan(otro.idx.length);
  });

  it.each(PIEZAS.cabezas)("en una cabeza %s los lentes no atraviesan la cara ni el pelo", (cabeza) => {
    const s = craneo(cabeza);
    for (const nivel of NIVELES) for (const cara of ["redondos", "cuadrados", "sol", "contenta"]) {
      const lentes = puntos(moldea(nivel, (t) => moldearLentes(t, s, cara)));
      expect(lentes.length).toBeGreaterThan(20);
      for (const [x, y, z] of lentes) {
        // Los aros, por delante de la cara, y las patillas, por afuera de la cabeza hasta que se pierden atrás de la oreja.
        if (z > 9.5) expect(z - alFrente(s, x, y), `${cara} ${x} ${y}`).toBeGreaterThan(-0.1);
        else if (z > 1) { const [a, b] = s.en(y); expect(Math.hypot(x / a, z / b), `${cara} ${x} ${y} ${z}`).toBeGreaterThan(0.93); }
      }
      // Los ojos quedan detrás del vidrio, también los más grandes.
      const vidrio = Math.min(...lentes.filter(([x, y]) => Math.abs(Math.abs(x) - 5.35) < 1 && y > 3).map((p) => p[2]));
      const ojos = puntos(moldea(nivel, (t) => moldearRasgo(t, s, true, CARAS[cara]!.split(" ")[0] || "abiertos", "")));
      if (vidrio < Infinity) expect(Math.max(...ojos.filter(([x, y]) => Math.abs(Math.abs(x) - 5.35) < 1 && y > 2.5).map((p) => p[2]))).toBeLessThan(vidrio + 0.6);
    }
    const frente = alFrente(s, 0, 0.7);
    for (const pelo of PIEZAS.pelos) for (const suelto of ["nada", "suelto", "largo"]) for (const [x, y, z] of puntos(moldea(0, (t) => moldearPelo(t, s, pelo, suelto)))) {
      // Delante de los vidrios no cae ni un pelo.
      if (Math.abs(x) < 9 && y < 3.6 && y > -3 && z > 0) expect(z, `${pelo} ${suelto} ${x.toFixed(1)} ${y.toFixed(1)}`).toBeLessThan(frente + 0.9 - 0.022 * x * x);
    }
  });

  it.each(PIEZAS.cabezas)("en una cabeza %s la cara entera está apoyada: nada flota ni se hunde", (cabeza) => {
    const s = craneo(cabeza);
    // Medido contra la piel: en el mentón, que se va para atrás, hacia adelante daría de más.
    for (const nivel of NIVELES) {
      const fijos = moldea(nivel, (t) => moldearRasgosFijos(t, s));
      for (const [x, y, z] of puntos(fijos)) expect(Math.abs(z - alFrente(s, x, y)), `${x} ${y}`).toBeLessThan(1.5);
      for (const cara of PIEZAS.caras) for (const suma of ["", "labios pestañas serena"]) for (const [x, y, z] of puntos(moldea(nivel, (t) => moldearCabeza(t, s, cara, false, suma)), (h) => h >= HUESO.ojos && h <= HUESO.bocaChica)) {
        const sale = (z - alFrente(s, x, y)) / Math.hypot(1, (alFrente(s, x, y + 0.1) - alFrente(s, x, y - 0.1)) / 0.2);
        expect(sale, `${cara} ${x} ${y}`).toBeGreaterThan(-1.05);
        expect(sale, `${cara} ${x} ${y}`).toBeLessThan(1.35);
      }
    }
  });

  it("la misma persona tiene siempre la misma cara, y son las piezas de la lista", () => {
    for (const n of ["Ana", "Beto", "Nora", "Alex", "Rosa"]) {
      const c = clave(n)!, { suma, hecho, ...piezas } = elegirMuneco(c);
      expect(piezas).toEqual(elegir(c));
      expect(hecho).toBe(false);
      expect(["", "pestañas"]).toContain(suma);
      expect(elegirMuneco(clave(`${n} `)!)).toEqual(elegirMuneco(c));
    }
  });
});
