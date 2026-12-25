// @vitest-environment jsdom
/**
 * Lo de los dólares de Ganaste no deja trabajo colgado cuando la página ya no está: si el bloque se fue de la página (se cerró,
 * o una prueba ya limpió la suya), no se programa ningún reloj ni se completa nada. Y el reloj del anuncio no depende de
 * `window`: cuando la página sí está, se programa igual aunque `window` no exista.
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, setLang, texto, usarTextos } from "../idioma";
import type { BotonDeGoogle, DepsDelCelular } from "./celular";
import { depsDeDemostracion } from "./demostracion";
import { pintarGano } from "./despues";
import { campanaDeEjemplo } from "./ejemplo";
import { completarEnDolares, DURA_EL_ANUNCIO_MS, type MemoriaDelAnuncio } from "./ganaste-dolares";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { TEXTOS_CAMPANA } from "./textos";

const main = /<main[\s\S]*<\/main>/.exec(readFileSync("participar.html", "utf8"))?.[0] ?? "";
const AHORA = Date.UTC(2026, 10, 25, 18, 0);
usarTextos(TEXTOS_CAMPANA);

const google: BotonDeGoogle = { montar: () => () => undefined };

/** Ganaste pintado en una campaña de personas de la red principal con tres premios de 40 dólares, con un reloj que la prueba mueve. */
function ganaste(): { raiz: HTMLElement; deps: DepsDelCelular; mover: (ms: number) => void } {
  document.body.innerHTML = main;
  setLang("es");
  const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
  let ahora = AHORA;
  const base = {
    tx: texto,
    idioma: getLang,
    enApp: false,
    ahora: () => ahora,
    cada: () => () => undefined,
    visible: () => true,
    alVolver: () => () => undefined,
    vibrar: () => undefined,
    movimientoReducido: () => false,
  };
  const campana = { ...campanaDeEjemplo(AHORA), red: "mainnet" as const, premios: [400000000n, 400000000n, 400000000n] };
  const deps: DepsDelCelular = { ...depsDeDemostracion(base, campana, null), persona: { google, pantallas: PANTALLAS_DE_PERSONA } };
  pintarGano(raiz, deps, { avisado: false, comprobante: "/verificar.html?demo=1", codigo: "0421" });
  return {
    raiz,
    deps,
    mover: (ms) => {
      ahora += ms;
      vi.advanceTimersByTime(ms);
    },
  };
}

/** Deja correr todas las tareas en cola, como lo que queda pendiente después de cerrar la página. */
const asentar = async (): Promise<void> => {
  for (let vuelta = 0; vuelta < 5; vuelta += 1) await Promise.resolve();
};

const completado = (raiz: HTMLElement): boolean => raiz.querySelector("[data-cmp-dolares]") !== null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("Ganaste en dólares con la página cerrada", () => {
  it("si la página se cierra antes de decidir el anuncio, no queda ningún reloj", async () => {
    const { raiz, deps } = ganaste();
    const memoria: MemoriaDelAnuncio = { festejo: AHORA };
    completarEnDolares(raiz, deps, memoria);
    document.body.innerHTML = "";
    await asentar();
    expect(vi.getTimerCount()).toBe(0);
    expect(completado(raiz)).toBe(false);
  });

  it("con la página ya cerrada, completar no deja reloj ni suma nada, como lo que baja después de terminar", async () => {
    const { raiz, deps } = ganaste();
    document.body.innerHTML = "";
    completarEnDolares(raiz, deps, { festejo: AHORA });
    await asentar();
    expect(vi.getTimerCount()).toBe(0);
    expect(completado(raiz)).toBe(false);
  });

  it("con la página ya cerrada y el anuncio decidido, tampoco programa el reloj", () => {
    const { raiz, deps } = ganaste();
    document.body.innerHTML = "";
    completarEnDolares(raiz, deps, { festejo: AHORA, anuncioHasta: AHORA + DURA_EL_ANUNCIO_MS, decidiendo: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si la página se cierra durante el anuncio, al terminar no completa un bloque que ya nadie ve", async () => {
    const { raiz, deps, mover } = ganaste();
    completarEnDolares(raiz, deps, { festejo: AHORA });
    await asentar();
    expect(vi.getTimerCount()).toBe(1);
    document.body.innerHTML = "";
    expect(() => mover(DURA_EL_ANUNCIO_MS)).not.toThrow();
    expect(completado(raiz)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con la página abierta el reloj del anuncio se programa igual aunque window no exista", () => {
    const { raiz, deps } = ganaste();
    vi.stubGlobal("window", undefined);
    expect(() => completarEnDolares(raiz, deps, { festejo: AHORA, anuncioHasta: AHORA + DURA_EL_ANUNCIO_MS, decidiendo: true })).not.toThrow();
    expect(vi.getTimerCount()).toBe(1);
    expect(completado(raiz)).toBe(false);
  });

  it("con la página abierta todo sigue igual: al terminar el anuncio llega Recibir mi premio", async () => {
    const { raiz, deps, mover } = ganaste();
    completarEnDolares(raiz, deps, { festejo: AHORA });
    await asentar();
    expect(completado(raiz)).toBe(false);
    mover(DURA_EL_ANUNCIO_MS);
    expect(completado(raiz)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
