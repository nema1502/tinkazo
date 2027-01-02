import { beforeEach, describe, expect, it } from "vitest";
import { cuentaDePrueba, lineaDePrueba } from "../campana/cuentas-de-prueba";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { ponerPublico } from "../foto/escena";
import type { SorteoDelEvento } from "../protocol/evento";
import { PROOF_VERSION, type Proof } from "../protocol/proof";
import { datosDeComprobante, fotoDeEvento, fotoDeSorteo } from "./compartir";

/** La foto que se comparte desde Mis sorteos dibuja a la misma persona que la tarjeta de ese sorteo: sale de la lista como se leyó en el juego (#542). */
const LINEAS = [lineaDePrueba(1), lineaDePrueba(2), lineaDePrueba(3)], NOMBRES = ["Nora", "NORA", "Beto"];
const comprobante = (names: string[]): Proof => ({ v: PROOF_VERSION, names, round: 7, signature: "ab", prize: "Termo", net: "mainnet", contract: "C", id: "1" });
const deEvento = (names: string[], ganadores: string[]): SorteoDelEvento => ({ ...comprobante(names), ganadores });
const conNombres = (): void => ponerEtiquetas(new Map(LINEAS.map((l, i) => [l, NOMBRES[i] as string])), "personas");
/** De qué lista sale cada uno de los dibujados, y el público. */
const listas = (f: ReturnType<typeof fotoDeSorteo>): unknown[] => [...f.filas.flatMap((x) => (x.quienes ?? []).map((q) => q.gente)), f.gente];

beforeEach(() => ponerEtiquetas(new Map()));

describe("en una campaña de personas", () => {
  it("un sorteo solo: la lista de nombres, si esta pestaña la conoce", () => {
    conNombres();
    const d = datosDeComprobante(comprobante(LINEAS), "https://tinkazo.app/verificar.html#r", ["NORA"]);
    expect(d.gente).toEqual(NOMBRES);
    expect(listas(fotoDeSorteo("es", d))).toEqual([NOMBRES, NOMBRES]);
  });

  it("el evento, también", () => {
    conNombres();
    expect(listas(fotoDeEvento("es", "Feria", [deEvento(LINEAS, ["NORA"])]))).toEqual([NOMBRES, NOMBRES]);
  });

  it("sin los nombres quedan las líneas, que se dibujan con el hueco neutro", () => {
    expect(datosDeComprobante(comprobante(LINEAS), "https://tinkazo.app/verificar.html#r", ["Lugar 2 de la lista"]).gente).toEqual(LINEAS);
    expect(listas(fotoDeEvento("es", "Feria", [deEvento(LINEAS, ["Lugar 2 de la lista"])]))).toEqual([LINEAS, LINEAS]);
  });
});

describe("con equipos", () => {
  const CUENTAS = [cuentaDePrueba(1), cuentaDePrueba(2)], EQUIPOS = ["Los Pumas del Sur", "Las Vicuñas"];
  const deQuien = (f: ReturnType<typeof fotoDeSorteo>): unknown[] => f.filas.flatMap((x) => (x.quienes ?? []).map((q) => q.nombre));
  const enlace = "https://tinkazo.app/verificar.html#r";

  it("si esta pestaña conoce sus nombres, cada equipo va con la cara que tuvo en el juego", () => {
    ponerEtiquetas(new Map(CUENTAS.map((c, i) => [c, EQUIPOS[i] as string])));
    for (const f of [fotoDeSorteo("es", datosDeComprobante(comprobante(CUENTAS), enlace, [CUENTAS[1] as string])), fotoDeEvento("es", "Feria", [deEvento(CUENTAS, [CUENTAS[1] as string])])]) {
      expect(listas(f)).toEqual([EQUIPOS, EQUIPOS]);
      // Con su nombre está en la lista: sale de ahí, y no queda también en el público.
      expect(deQuien(f)).toEqual(["Las Vicuñas"]);
    }
  });

  it("sin sus nombres, o con una lista de nombres, va como se selló", () => {
    for (const names of [CUENTAS, ["Ana", "Beto"]]) {
      const ganador = names[0] as string;
      for (const f of [fotoDeSorteo("es", datosDeComprobante(comprobante(names), enlace, [ganador])), fotoDeEvento("es", "Feria", [deEvento(names, [ganador])])]) {
        expect(listas(f)).toEqual([names, names]);
        expect(deQuien(f)).toEqual([ganador]);
      }
    }
  });
});

it("con varias participaciones, el público de la foto de un evento tiene a cada persona una vez y a quien ganó, ninguna", () => {
  const names = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto (1/2)", "Beto (2/2)", "Nora (1/1)"];
  const f = fotoDeEvento("es", "Feria", [deEvento(names, ["Ana (2/3)"])]);
  const ganaron = new Set(f.filas.flatMap((x) => (x.quienes ?? []).map((q) => q.nombre)));
  expect([...ganaron]).toEqual(["Ana"]);
  const publico = ponerPublico(f.gente ?? [], ganaron, 200, 1200, 600, 6).map((g) => g.nombre);
  expect([...publico].sort()).toEqual(["Beto", "Nora"]);
  // Y quien se dibuja sale de la misma lista que la foto del sorteo solo.
  expect(listas(f)).toEqual([names.map((n) => n.slice(0, -6)), names.map((n) => n.slice(0, -6))]);
});
