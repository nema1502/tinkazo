// @vitest-environment jsdom
/**
 * El papel picado de Ganaste en una campaña de personas con el premio en dólares no se corta cuando lo de Ganaste termina de
 * bajarse con la pantalla ya pintada. Pasa con quien abre la página después del sorteo: llega a Ganaste casi sin esperar, y la
 * descarga que empezó en la espera termina después. Mientras dura el anuncio no se suma nada, y al terminar
 * llega Recibir mi premio, sin pintar la pantalla de nuevo.
 * La descarga se frena a mano con una compuerta: el orden no depende de cuánto tarde en transformarse el módulo.
 * Al abrirla se entrega el módulo de verdad que ya se bajó antes de la prueba. Pedirlo recién ahí con `importarOriginal` sale del
 * proceso de la prueba para ubicar el archivo, y esa espera no la cuenta `vi.dynamicImportSettled`.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { AHORA, asentar, pasar, prepararCelular, propio, publico } from "./celular-falso";
import type { BotonDeGoogle } from "./celular";
import { campanaDeEjemplo } from "./ejemplo";
import { guardarMemoria, SIN_CUENTA } from "./memoria";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { DURA_EL_ANUNCIO_MS } from "./ganaste-dolares";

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
const CODIGO = "0421";
const RECIBIR = "Recibir mi premio";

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

/** Un botón de Google que no se usa: la persona ya está anotada y se reconoce por lo que recuerda su celular. */
const google: BotonDeGoogle = { montar: () => () => undefined };

beforeAll(async () => {
  // El módulo de verdad queda bajado y transformado: al abrir la compuerta se entrega enseguida.
  compuerta.real = await vi.importActual<typeof import("./premio")>("./premio");
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});

afterEach(async () => {
  compuerta.abrir();
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  setLang("es");
});

describe("el festejo de Ganaste con lo de los dólares bajando tarde", () => {
  it("quien abre la página después del sorteo ve su festejo entero, y Recibir mi premio llega sin pintar de nuevo", async () => {
    // Anotada y sin resultado guardado: la página pasa por la espera y enseguida llega a Ganaste.
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({
      sala: SALA,
      persona: { google, pantallas: PANTALLAS_DE_PERSONA },
      memoria,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: CODIGO }),
      resultado: async () => ({ ganadoras: ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"], comprobante: "/verificar.html?demo=1" }),
      campana: { ...campanaDeEjemplo(AHORA), red: "mainnet" },
    });
    await pasar(50);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    const pintado = mundo.raiz.querySelector<HTMLElement>("#cmp-estado .cmp-hero");
    const festejo = mundo.raiz.querySelector("#cmp-estado > .cmp-festejo");
    expect(pintado).not.toBeNull();
    expect(festejo).not.toBeNull();
    // Lo de los dólares todavía se está bajando.
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")).toBeNull();

    compuerta.abrir();
    await vi.dynamicImportSettled();
    await asentar();
    expect(compuerta.entregado).toBe(true);
    // Llegó con el anuncio en curso: tampoco dice cómo cobrar mientras la sala festeja.
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")).toBeNull();
    // Termina el anuncio, contado desde el festejo, y Recibir mi premio llega solo.
    for (let vuelta = 0; vuelta < 3 && !mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]"); vuelta += 1) await pasar(DURA_EL_ANUNCIO_MS);
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")?.textContent).toBe(RECIBIR);
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
    // La pantalla es la misma que se pintó al llegar, con su papel picado.
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-hero")).toBe(pintado);
    expect(festejo?.isConnected).toBe(true);
  });
});
