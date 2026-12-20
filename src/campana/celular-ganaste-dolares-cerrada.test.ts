// @vitest-environment jsdom
/**
 * Lo de los dólares de Ganaste que termina de bajar cuando la página ya se cerró no deja ningún reloj programado. Es lo que
 * pasa al final de una prueba: limpia su página de mentira y lo que se bajaba sigue corriendo. Si ahí programaba un reloj,
 * corría cuando `window` ya no existía y frenaba la batería con un error suelto.
 * La descarga se frena a mano con una compuerta, como en `celular-ganaste-dolares-festejo.test.ts`: el orden no depende de cuánto
 * tarde en transformarse el módulo. Al abrirla se entrega el módulo de verdad, ya bajado antes de la prueba.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { AHORA, asentar, pasar, prepararCelular, propio, publico } from "./celular-falso";
import type { BotonDeGoogle } from "./celular";
import { guardarMemoria, SIN_CUENTA } from "./memoria";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";

const compuerta = vi.hoisted(() => {
  let soltar = (): void => undefined;
  const abierta = new Promise<void>((resolver) => {
    soltar = resolver;
  });
  return { abierta, abrir: (): void => soltar(), entregado: false, real: null as typeof import("./premio") | null };
});

vi.mock("./premio", async (importarOriginal) => {
  await compuerta.abierta;
  const modulo = compuerta.real ?? (await importarOriginal<typeof import("./premio")>());
  compuerta.entregado = true;
  return modulo;
});

const SALA = "evento-ejemplo";

function almacenFalso(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (clave) => {
      datos.delete(clave);
    },
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

const google: BotonDeGoogle = { montar: () => () => undefined };

beforeAll(async () => {
  compuerta.real = await vi.importActual<typeof import("./premio")>("./premio");
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(async () => {
  compuerta.abrir();
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  setLang("es");
});

describe("lo de los dólares que baja con la página ya cerrada", () => {
  it("no deja ningún reloj programado ni completa Ganaste", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({
      sala: SALA,
      persona: { google, pantallas: PANTALLAS_DE_PERSONA },
      memoria,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: "0421" }),
      resultado: async () => ({ ganadoras: ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"], comprobante: "/verificar.html?demo=1" }),
    });
    await pasar(50);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(compuerta.entregado).toBe(false);

    // La prueba termina y limpia su página mientras lo de los dólares sigue bajando.
    document.body.innerHTML = "";
    const relojes = vi.getTimerCount();
    compuerta.abrir();
    await vi.dynamicImportSettled();
    await asentar();
    expect(compuerta.entregado).toBe(true);
    expect(vi.getTimerCount()).toBe(relojes);
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")).toBeNull();
  });
});
