import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clavesDeLista } from "../../personajes/lista";
import { VESTIDOR } from "../../personajes/clave";
import { olvidarLaGente } from "../../quien-es-quien";
import { personas, prepararPersonas } from "./toborochi-personas";

/** Vestir a doscientas personas de una vez frena un celular: lo que se adelantó con la página quieta no se hace otra vez. */

vi.mock("../../personajes/lista", async (orig) => {
  const real = await orig<typeof import("../../personajes/lista")>();
  return { ...real, clavesDeLista: vi.fn(real.clavesDeLista) };
});

const lista = (n: number, de = "Persona"): string[] => Array.from({ length: n }, (_, i) => `${de} ${i + 1}`);
let quietas: (() => void)[];
beforeEach(() => {
  quietas = [];
  vi.stubGlobal("requestIdleCallback", (f: () => void) => quietas.push(f));
  let hora = 0;
  // Cada mirada al reloj cuenta tres milisegundos: así la prueba no depende de la máquina.
  vi.spyOn(performance, "now").mockImplementation(() => (hora += 3));
  vi.mocked(clavesDeLista).mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("si alguien cambia de personaje después de cerrar la lista, el juego sale con el nuevo", () => {
  const gente = ["Ana Quispe", "Beto Rojas"], antes = personas(gente), de = { ...VESTIDOR };
  VESTIDOR.lista = (van) => van.map((k, i) => (i === 0 ? (`${k}!` as typeof k) : k));
  try {
    olvidarLaGente();
    expect(personas(gente)).toEqual([`${antes[0]}!`, antes[1]]);
  } finally {
    Object.assign(VESTIDOR, { lista: undefined }, de);
    olvidarLaGente();
  }
  expect(personas(gente)).toEqual(antes);
});

describe("si el juego empieza antes de terminar de vestir a la gente", () => {
  it("sigue desde donde iba, y todos salen vestidos igual que de una vez", () => {
    const gente = lista(60), deUna = [...clavesDeLista(gente)];
    vi.mocked(clavesDeLista).mockClear();
    const listo = vi.fn();
    prepararPersonas(gente, listo);
    for (let k = 0; k < 10; k++) quietas.shift()?.();
    expect(listo).not.toHaveBeenCalled();
    expect(personas(gente)).toEqual(deUna);
    expect(clavesDeLista, "no se empieza de cero").not.toHaveBeenCalled();
    // Lo que quedaba en la fila ya no hace nada, y pedirla otra vez da la misma.
    while (quietas.length) quietas.shift()!();
    expect(listo).not.toHaveBeenCalled();
    expect(personas(gente)).toBe(personas(gente));
  });

  it("si se pide otra vez la misma lista a medio hacer, tampoco empieza de cero", () => {
    const gente = lista(40, "Vecina"), veces = vi.fn();
    prepararPersonas(gente, () => veces("primera"));
    for (let k = 0; k < 8; k++) quietas.shift()?.();
    const faltaban = quietas.length;
    prepararPersonas(gente, () => veces("segunda"));
    let vueltas = 0;
    while (quietas.length) {
      quietas.shift()!();
      vueltas++;
    }
    expect(faltaban).toBeGreaterThan(0);
    expect(veces.mock.calls).toEqual([["segunda"]]);
    // Son dos pasos por persona y tres por vuelta: cuarenta de cero son más de veintiséis vueltas.
    expect(vueltas).toBeLessThan(22);
    expect(personas(gente)).toHaveLength(40);
  });

  it("si la que empieza es otra lista, la de antes no se mezcla", () => {
    prepararPersonas(lista(30, "Socia"), () => undefined);
    for (let k = 0; k < 5; k++) quietas.shift()?.();
    const otra = lista(12, "Socio");
    expect(personas(otra)).toEqual(clavesDeLista(otra));
    expect(personas(lista(30, "Socia"))).toEqual(clavesDeLista(lista(30, "Socia")));
  });
});
