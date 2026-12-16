// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La espera en la página (`freeze.ts`, `startCountdown`) no lleva reloj ni cuenta regresiva: dice que todavía nadie sabe
 * quién gana, en los últimos cinco segundos Ya casi, y después que ya se puede sortear. El botón acompaña, apagado, con
 * Falta un momento. La cuenta sigue corriendo por dentro. Con el reloj de la prueba y sin red.
 */

vi.mock("../protocol/quicknet", async (orig) => {
  const o = await orig<typeof import("../protocol/quicknet")>();
  // Nadie sale a la red: la ronda que se pida, todavía no nació.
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
const sellar = async (nombres: string[]): Promise<void> => {
  const freeze = await import("./freeze");
  const { targetRound } = await import("../protocol/quicknet");
  const { listHash } = await import("../protocol/canonical");
  const { bytesToHex } = await import("@noble/hashes/utils.js");
  const ahora = Math.floor(Date.now() / 1000);
  const ronda = targetRound(ahora, 15);
  const sello = { names: nombres, listHash: bytesToHex(listHash(nombres)), sealedAt: ahora, prize: "Una pizza", round: ronda, numWinners: 1 };
  freeze.resumeFrozen(sello);
};

const caja = (): string => document.getElementById("wait-left")?.textContent ?? "";
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-21T20:00:00Z") });
  history.replaceState(null, "", "/?lang=es");
  const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Element.prototype.scrollIntoView = () => undefined;
  const nada = (): undefined => undefined;
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: nada,
    removeEventListener: nada,
    addListener: nada,
    removeListener: nada,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, "", "/");
});

describe("la espera en la página, sin reloj", () => {
  it("dice que nadie sabe quién gana, después Ya casi y al final que ya se puede sortear, sin un solo número", async () => {
    await sellar(["Ana", "Beto", "Caro"]);
    expect(caja()).toBe(T.es.espSticker);
    expect(boton().textContent).toBe(T.es.espMomento);
    expect(boton().disabled).toBe(true);
    const visto = new Set<string>();
    // Toda la espera con el reloj de la prueba, hasta que nace la ronda elegida.
    for (let i = 0; i < 80 && boton().disabled; i++) {
      visto.add(`${caja()} | ${boton().textContent}`);
      await vi.advanceTimersByTimeAsync(250);
    }
    expect([...visto]).toEqual([`${T.es.espSticker} | ${T.es.espMomento}`, `${T.es.cortinaNumero} | ${T.es.cortinaNumero}`]);
    expect([...visto].join(" ")).not.toMatch(/\d/);
    expect(caja()).toBe(T.es.waitNow);
    expect(boton().textContent).toBe(T.es.draw);
  });

  it("vuelve a empezar al sellar otra lista", async () => {
    await sellar(["Ana", "Beto", "Caro"]);
    await vi.advanceTimersByTimeAsync(20000);
    expect(caja()).toBe(T.es.waitNow);
    await sellar(["Dora", "Eva"]);
    expect(caja()).toBe(T.es.espSticker);
    expect(boton().textContent).toBe(T.es.espMomento);
  });
});
