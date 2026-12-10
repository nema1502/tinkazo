// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La cuenta regresiva de la página (`freeze.ts`, `startCountdown`) es una sola. Retomar un sorteo con otro ya sellado en
 * pantalla (`resumeFrozen` no pasa por `unfreeze`) arma una cuenta nueva: la anterior se corta, y no queda un intervalo
 * vivo para siempre. Con el reloj de la prueba y sin red.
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

/** Retoma un sorteo con la ronda a `segundos` de ahora (cinco por defecto; negativo, una ronda que ya nació), por el mismo camino que Mis sorteos. */
const retomar = async (nombres: string[], segundos = 5): Promise<void> => {
  const freeze = await import("./freeze");
  const { targetRound } = await import("../protocol/quicknet");
  const { listHash } = await import("../protocol/canonical");
  const { bytesToHex } = await import("@noble/hashes/utils.js");
  const ahora = Math.floor(Date.now() / 1000);
  freeze.resumeFrozen({ names: nombres, listHash: bytesToHex(listHash(nombres)), sealedAt: ahora, prize: "Una pizza", round: segundos >= 0 ? targetRound(ahora, segundos) : 1, numWinners: 1 });
};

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

describe("La cuenta regresiva de la página es una sola", () => {
  it("retomar un sorteo con otro ya sellado deja un solo intervalo vivo", async () => {
    await retomar(["Ana", "Beto", "Caro"]);
    const conUna = vi.getTimerCount();
    await retomar(["Dora", "Eva"]);
    // La segunda cuenta reemplaza a la primera: los intervalos vivos no crecen.
    expect(vi.getTimerCount()).toBe(conUna);
  });

  it("la cuenta anterior ya no corre: no queda ningún intervalo de 250 ms suelto", async () => {
    const armados: number[] = [];
    const cortados: number[] = [];
    const setReal = window.setInterval;
    const clearReal = window.clearInterval;
    window.setInterval = ((...a: Parameters<typeof window.setInterval>) => {
      const id = setReal.apply(window, a) as unknown as number;
      if (a[1] === 250) armados.push(id);
      return id;
    }) as typeof window.setInterval;
    window.clearInterval = ((id?: number) => {
      if (id !== undefined) cortados.push(id);
      return clearReal.call(window, id);
    }) as typeof window.clearInterval;
    try {
      await retomar(["Ana", "Beto", "Caro"]);
      await retomar(["Dora", "Eva"]);
      await retomar(["Fer", "Gus"]);
    } finally {
      window.setInterval = setReal;
      window.clearInterval = clearReal;
    }
    expect(armados.length).toBe(3);
    // Las dos primeras cuentas se cortaron al armar la siguiente: solo la última sigue viva.
    expect(armados.filter((id) => !cortados.includes(id))).toEqual([armados[2]]);
  });

  it("si la ronda ya nació al retomar, la cuenta termina en el primer tic y no deja ningún intervalo armado", async () => {
    const armados: number[] = [];
    const cortados: number[] = [];
    const setReal = window.setInterval;
    const clearReal = window.clearInterval;
    window.setInterval = ((...a: Parameters<typeof window.setInterval>) => {
      const id = setReal.apply(window, a) as unknown as number;
      if (a[1] === 250) armados.push(id);
      return id;
    }) as typeof window.setInterval;
    window.clearInterval = ((id?: number) => {
      if (id !== undefined) cortados.push(id);
      return clearReal.call(window, id);
    }) as typeof window.clearInterval;
    try {
      await retomar(["Ana", "Beto", "Caro"], -1);
      // El primer tic ya escribió "Ya se puede sortear".
      expect(document.getElementById("wait-left")?.textContent).toBe(T.es.waitNow);
    } finally {
      window.setInterval = setReal;
      window.clearInterval = clearReal;
    }
    // Nada armado, o lo armado ya está cortado: no queda un intervalo vivo repintando la página.
    expect(armados.filter((id) => !cortados.includes(id))).toEqual([]);
  });
});
