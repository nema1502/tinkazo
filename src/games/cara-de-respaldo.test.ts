// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** La cara de respaldo de un juego: si la pantalla del show no llegó a bajar, la pide cada persona, y algunas con el juego andando. */
const h = vi.hoisted(() => ({ armadas: 0, pedidas: [] as unknown[] }));
vi.mock("../quien-es-quien", async (orig) => {
  const de = await orig<typeof import("../quien-es-quien")>();
  return { ...de, quienEsQuien: (...a: Parameters<typeof de.quienEsQuien>) => (h.armadas++, de.quienEsQuien(...a)) };
});
vi.mock("../ui/show/gentio", () => ({ retratoDe: (k: unknown) => (h.pedidas.push(k), document.createElement("canvas")) }));

import { contarLaListaCerrada } from "../lista-cerrada";
import { clavesDeLasLineas } from "../quien-es-quien";
import { escribir, NADA } from "../vestidor/codigo";
import { vestirALaLista } from "../vestidor/registro";
import { caraDeRespaldo } from "./cara-de-respaldo";

beforeEach(() => vi.stubEnv("VITE_MUNDO", "1"));
afterEach(() => {
  vi.unstubAllEnvs();
  contarLaListaCerrada(() => null);
  h.armadas = 0;
  h.pedidas.length = 0;
});

it("la lista se lee una vez, y no una por cada cara", () => {
  const lista = ["Ana Quispe", "ANA QUISPE", "Aná Quispe", "Beto Rojas", "Nora Paz"];
  // Como la dice quien sortea: un arreglo nuevo cada vez.
  contarLaListaCerrada(() => [...lista]);
  for (const n of lista) caraDeRespaldo(n, 64);
  expect(h.armadas).toBe(1);
  expect(h.pedidas).toEqual(clavesDeLasLineas(lista));
});

it("si alguien cambia de personaje, con la misma lista sale el nuevo", () => {
  const lista = ["Ana Quispe", "Beto Rojas"], codigo = escribir({ ...NADA, peinado: 8 });
  contarLaListaCerrada(() => [...lista]);
  caraDeRespaldo("Ana Quispe", 64);
  vestirALaLista(() => new Map([["Ana Quispe", codigo]]));
  caraDeRespaldo("Ana Quispe", 64);
  vestirALaLista(null);
  expect(h.pedidas[1]).not.toBe(h.pedidas[0]);
  expect(String(h.pedidas[1])).toContain(codigo);
});

it("con otra lista, la gente es la de esa lista", () => {
  for (const lista of [["Ana Quispe", "ANA QUISPE"], ["ANA QUISPE", "Ana Quispe"]]) {
    h.pedidas.length = 0;
    contarLaListaCerrada(() => [...lista]);
    for (const n of lista) caraDeRespaldo(n, 64);
    expect(h.pedidas).toEqual(clavesDeLasLineas(lista));
  }
});
