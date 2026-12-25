// @vitest-environment jsdom
/**
 * En una campaña de personas con el premio en dólares, cómo cobrar vive en lo de Ganaste, que se baja aparte. Si esa descarga
 * falla (la red se corta un momento, o el navegador de una app la cancela), la página la vuelve a pedir sola mientras quien
 * ganó mira su pantalla: cada consulta de la sala que la deja en Ganaste la pide de nuevo. Reglas del sorteo le prometió que
 * esta misma página le dice cómo cobrar. Como el anuncio cuenta desde el festejo, si ya terminó, llega en cuanto baja.
 * La descarga falla a mano hasta que la prueba dice que volvió la red. Entonces entrega el módulo de verdad que ya se bajó antes
 * de la prueba: pedirlo recién ahí con `importarOriginal` sale del proceso de la prueba para ubicar el archivo, y esa espera no la
 * cuenta `vi.dynamicImportSettled`.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { AHORA, asentar, pasar, prepararCelular, propio, publico } from "./celular-falso";
import type { BotonDeGoogle } from "./celular";
import { campanaDeEjemplo } from "./ejemplo";
import { guardarMemoria, SIN_CUENTA } from "./memoria";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { DURA_EL_ANUNCIO_MS } from "./ganaste-dolares";

const descarga = vi.hoisted(() => ({ fallas: Number.POSITIVE_INFINITY, pedidos: 0, real: null as typeof import("./premio") | null }));

vi.mock("./premio", async (importarOriginal) => {
  descarga.pedidos += 1;
  if (descarga.fallas > 0) {
    descarga.fallas -= 1;
    throw new Error("sin red");
  }
  return descarga.real ?? importarOriginal<typeof import("./premio")>();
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
  // El módulo de verdad queda transformado: cuando la descarga deja de fallar se entrega enseguida.
  descarga.real = await vi.importActual<typeof import("./premio")>("./premio");
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  setLang("es");
});

describe("lo de Ganaste no se pudo bajar", () => {
  /** La memoria de una persona anotada que todavía no sabe el resultado. */
  function anotada(): Storage {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    return memoria;
  }

  const linea = (raiz: HTMLElement): HTMLElement | null => raiz.querySelector<HTMLElement>("#cmp-estado [data-cmp-dolares]");

  it("la consulta de Ganaste lo vuelve a pedir y, pasado el anuncio, quien ganó ve cómo cobrar", async () => {
    const mundo = await prepararCelular({
      sala: SALA,
      persona: { google, pantallas: PANTALLAS_DE_PERSONA },
      memoria: anotada(),
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: CODIGO }),
      resultado: async () => ({ ganadoras: ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"], comprobante: "/verificar.html?demo=1" }),
      campana: { ...campanaDeEjemplo(AHORA), red: "mainnet" },
    }, true);
    await pasar(50);
    await vi.dynamicImportSettled();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    // Lo que salió a bajarse (en la espera y al llegar a Ganaste) falló.
    expect(descarga.pedidos).toBeGreaterThan(0);
    const pintado = mundo.raiz.querySelector<HTMLElement>("#cmp-estado .cmp-hero");
    await pasar(DURA_EL_ANUNCIO_MS);
    expect(linea(mundo.raiz)).toBeNull();

    // Vuelve la red, y la consulta de cada minuto de Ganaste lo vuelve a pedir.
    descarga.fallas = 0;
    const pedidos = descarga.pedidos;
    await pasar(30_000);
    await mundo.disparar(60_000);
    await vi.dynamicImportSettled();
    await asentar();
    expect(descarga.pedidos).toBe(pedidos + 1);
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
    // En su lugar, sin pintar la pantalla de nuevo.
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-hero")).toBe(pintado);
  });
});
