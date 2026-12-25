// @vitest-environment jsdom
/**
 * El celular de quien ganó se entera de que la marca escribió su código (issue 848), con la pantalla de Ganaste de verdad y un reloj que
 * mueve la prueba: en menos de cinco segundos, solo con la página a la vista, por diez minutos, y dando el anuncio por terminado.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, setLang, texto, usarTextos } from "../idioma";
import type { BotonDeGoogle, DepsDelCelular } from "./celular";
import { PREGUNTA_DURANTE_MS } from "./codigo-visto";
import { depsDeDemostracion } from "./demostracion";
import { pintarGano } from "./despues";
import { campanaDeEjemplo } from "./ejemplo";
import { completarEnDolares, type MemoriaDelAnuncio } from "./ganaste-dolares";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { TEXTOS_CAMPANA } from "./textos";

const main = /<main[\s\S]*<\/main>/.exec(readFileSync("participar.html", "utf8"))?.[0] ?? "";
const AHORA = Date.UTC(2026, 11, 23, 18, 0);
const google: BotonDeGoogle = { montar: () => () => undefined };
const DICHO = "Listo, Alcancía Andina ya vio tu código.";
usarTextos(TEXTOS_CAMPANA);

/** Ganaste recién llegado, con su festejo, en una campaña de personas con dólares. `contesta` es lo que dice la sala. */
function ganaste(contesta: { ahora: boolean | "red" | null }, o: { idioma?: "es" | "en"; codigo?: string | null } = {}) {
  document.body.innerHTML = main;
  setLang(o.idioma ?? "es");
  const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
  const oyentes = new Set<() => void>();
  const m = { visible: true, preguntas: 0, vibro: 0, oyentes };
  const base = {
    tx: texto,
    idioma: getLang,
    enApp: false,
    ahora: () => Date.now(),
    cada: () => () => undefined,
    visible: () => m.visible,
    alVolver: (f: () => void) => {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    vibrar: () => void m.vibro++,
    movimientoReducido: () => false,
  };
  const campana = { ...campanaDeEjemplo(AHORA), red: "mainnet" as const, premios: [400000000n] };
  const visto = async (): Promise<boolean | "red" | null> => {
    m.preguntas++;
    return contesta.ahora;
  };
  const deps: DepsDelCelular = { ...depsDeDemostracion(base, campana, null), persona: { google, pantallas: PANTALLAS_DE_PERSONA, visto } };
  const memoria: MemoriaDelAnuncio = { festejo: AHORA };
  const pintar = (): void => {
    pintarGano(raiz, deps, { avisado: false, comprobante: null, codigo: o.codigo === undefined ? "0421" : o.codigo });
    completarEnDolares(raiz, deps, memoria);
  };
  pintar();
  return {
    raiz,
    m,
    pintar,
    linea: () => raiz.querySelector<HTMLElement>(".cmp-visto"),
    cobrar: () => raiz.querySelector("[data-cmp-dolares]") !== null,
    /** La página se va atrás o vuelve. */
    mostrar: async (visible: boolean) => {
      m.visible = visible;
      for (const f of [...oyentes]) f();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  setLang("es");
});

describe("la marca ya vio el código", () => {
  it("lo dice en menos de cinco segundos, una sola vez, y el anuncio se da por terminado", async () => {
    const sala = { ahora: false as boolean | "red" | null };
    const c = ganaste(sala);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(c.linea()?.textContent).toBe("");
    expect(c.linea()?.getAttribute("role")).toBe("status");
    expect(c.cobrar()).toBe(false);
    sala.ahora = true;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(c.linea()?.textContent).toBe(DICHO);
    expect(c.cobrar()).toBe(true);
    expect(c.m.vibro).toBe(1);
    const van = c.m.preguntas;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.m.preguntas).toBe(van);
    expect(c.m.oyentes.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si Ganaste se pinta de nuevo la línea sigue, sin volver a decirse", async () => {
    const c = ganaste({ ahora: true });
    await vi.advanceTimersByTimeAsync(0);
    c.pintar();
    expect(c.linea()?.textContent).toBe(DICHO);
    expect(c.linea()?.hasAttribute("role")).toBe(false);
    expect(c.raiz.querySelectorAll(".cmp-visto")).toHaveLength(1);
    expect(c.m.vibro).toBe(1);
  });

  it("en inglés también", async () => {
    const c = ganaste({ ahora: true }, { idioma: "en" });
    await vi.advanceTimersByTimeAsync(0);
    expect(c.linea()?.textContent).toBe("Done, Alcancía Andina has seen your code.");
  });
});

describe("cuándo pregunta", () => {
  it("con la página atrás no pregunta, y al volver pregunta en el momento", async () => {
    const sala = { ahora: false as boolean | "red" | null };
    const c = ganaste(sala);
    await vi.advanceTimersByTimeAsync(0);
    await c.mostrar(false);
    await vi.advanceTimersByTimeAsync(5_000);
    const van = c.m.preguntas;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(c.m.preguntas).toBe(van);
    sala.ahora = true;
    await c.mostrar(true);
    expect(c.linea()?.textContent).toBe(DICHO);
  });

  it("a los diez minutos deja de preguntar, y volver a la página lo retoma", async () => {
    const c = ganaste({ ahora: false });
    await vi.advanceTimersByTimeAsync(PREGUNTA_DURANTE_MS);
    const van = c.m.preguntas;
    expect(van).toBeGreaterThan(100);
    await vi.advanceTimersByTimeAsync(PREGUNTA_DURANTE_MS);
    expect(c.m.preguntas).toBe(van);
    await c.mostrar(true);
    expect(c.m.preguntas).toBe(van + 1);
  });

  it("sin conexión sigue probando, y donde el código no se escribe pregunta una sola vez", async () => {
    const sinRed = ganaste({ ahora: "red" });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sinRed.m.preguntas).toBeGreaterThan(3);
    vi.clearAllTimers();
    const deAntes = ganaste({ ahora: null });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(deAntes.m.preguntas).toBe(1);
    expect(deAntes.linea()?.textContent).toBe("");
  });

  it("sin un código en la pantalla no pregunta nada", async () => {
    const c = ganaste({ ahora: true }, { codigo: null });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(c.m.preguntas).toBe(0);
    expect(c.linea()).toBeNull();
  });
});
