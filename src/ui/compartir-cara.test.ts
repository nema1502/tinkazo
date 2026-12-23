import { beforeEach, describe, expect, it } from "vitest";
import { cuentaDePrueba, lineaDePrueba } from "../campana/cuentas-de-prueba";
import { ponerEtiquetas } from "../equipos/etiquetas";
import type { SorteoDelEvento } from "../protocol/evento";
import { PROOF_VERSION, type Proof } from "../protocol/proof";
import { datosDeComprobante, fotoDeEvento, fotoDeSorteo } from "./compartir";

/** La foto que se comparte desde Mis sorteos dibuja a la misma persona que la tarjeta de ese sorteo: sale de la lista como se leyó en el juego (#542). */
const LINEAS = [lineaDePrueba(1), lineaDePrueba(2), lineaDePrueba(3)], NOMBRES = ["Nora", "NORA", "Beto"];
const comprobante = (names: string[]): Proof => ({ v: PROOF_VERSION, names, round: 7, signature: "ab", prize: "Termo" });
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

it("una lista de cuentas o de nombres va como se selló", () => {
  const cuentas = [cuentaDePrueba(1), cuentaDePrueba(2)];
  ponerEtiquetas(new Map([[cuentas[0] as string, "Pumas"]]));
  for (const names of [cuentas, ["Ana", "Beto"]]) expect(datosDeComprobante(comprobante(names), "https://tinkazo.app/verificar.html#r", [names[0] as string]).gente).toEqual(names);
});
