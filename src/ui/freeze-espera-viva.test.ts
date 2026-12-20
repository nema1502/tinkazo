// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El botón de la herramienta mientras falta para sortear (`freeze.ts`, #626): sin pedir una versión de la espera es
 * exactamente el de siempre, solo la frase. Con `?espera=` o con la herramienta por momentos, la misma frase con la
 * animación al lado, que en Ya casi cambia de momento y se va cuando el botón pasa a Lanzar el sorteo.
 */

vi.mock("../protocol/quicknet", async (orig) => {
  const o = await orig<typeof import("../protocol/quicknet")>();
  return { ...o, fetchRound: async () => Promise.reject(new Error("sin red en la prueba")) };
});
vi.mock("../protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined, puede3D: () => false, usa3D: () => false }));
vi.mock("../contar", () => ({
  contar: () => undefined,
  contarUnaVez: () => undefined,
  contarPractica: () => undefined,
  errorContable: (c: string) => c,
  origenActual: () => "",
  refDe: () => ({}),
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));

/** Sella una lista con la ronda a unos quince segundos, por el mismo camino que retoma un sorteo de Mis sorteos. */
const sellar = async (): Promise<void> => {
  const freeze = await import("./freeze");
  const { targetRound } = await import("../protocol/quicknet");
  const { listHash } = await import("../protocol/canonical");
  const { bytesToHex } = await import("@noble/hashes/utils.js");
  const nombres = ["Ana", "Beto", "Caro"];
  const ahora = Math.floor(Date.now() / 1000);
  const sello = { names: nombres, listHash: bytesToHex(listHash(nombres)), sealedAt: ahora, prize: "Una pizza", round: targetRound(ahora, 15), numWinners: 1 };
  freeze.resumeFrozen(sello);
  // Los dibujos de la espera llegan aparte: se esperan para mirar el botón ya armado.
  await (await import("./espera-viva/index")).cargarEsperaViva();
};

const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;
const anim = (): HTMLElement | null => boton().querySelector(".espera-viva");

/** Toda la espera, de a un cuarto de segundo, anotando lo que se ve en el botón, hasta que se enciende. */
async function recorrer(mirar: () => void): Promise<void> {
  for (let i = 0; i < 80 && boton().disabled; i++) {
    mirar();
    await vi.advanceTimersByTimeAsync(250);
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-21T20:00:00Z") });
  sessionStorage.clear();
  const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Element.prototype.scrollIntoView = () => undefined;
  const nada = (): undefined => undefined;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: nada, removeEventListener: nada, addListener: nada, removeListener: nada })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, "", "/");
});

describe("el botón de la espera", () => {
  it("sin pedir una versión es el de siempre: solo la frase, sin un solo nodo más", async () => {
    history.replaceState(null, "", "/?lang=es");
    await sellar();
    const visto = new Set<string>();
    await recorrer(() => visto.add(boton().innerHTML));
    expect([...visto]).toEqual([T.es.espMomento, T.es.cortinaNumero]);
    expect(boton().innerHTML).toBe(T.es.draw);
  });

  it("con ?espera=llama: la frase de siempre con la llama al lado, Ya casi en la misma animación, y se va al encenderse", async () => {
    history.replaceState(null, "", "/?lang=es&espera=llama");
    await sellar();
    const primera = anim();
    expect(primera).not.toBeNull();
    expect(primera?.getAttribute("aria-hidden")).toBe("true");
    expect(primera?.dataset.version).toBe("llama");
    expect(primera?.querySelector(".ea-llama")).not.toBeNull();
    const visto = new Set<string>();
    await recorrer(() => {
      visto.add(`${boton().textContent} | ${anim()?.dataset.fase}`);
      // Una sola animación todo el tiempo, y siempre la misma.
      expect(boton().querySelectorAll(".espera-viva")).toHaveLength(1);
      expect(anim()).toBe(primera);
    });
    expect([...visto]).toEqual([`${T.es.espMomento} | momento`, `${T.es.cortinaNumero} | casi`]);
    // Nació la ronda: el botón dice Lanzar el sorteo y no queda ninguna animación.
    expect(boton().textContent).toBe(T.es.draw);
    expect(anim()).toBeNull();
  });

  it("con la herramienta por momentos y sin parámetro, el aguayo", async () => {
    history.replaceState(null, "", "/?lang=es&ficha=momentos");
    await sellar();
    expect(anim()?.dataset.version).toBe("tejido");
    expect(boton().textContent).toBe(T.es.espMomento);
  });
});
