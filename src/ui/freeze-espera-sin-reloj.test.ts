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

const internet = vi.hoisted(() => ({ como: "bien" as "bien" | "mudo" | "sin" }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => internet.como }));

/** El número de la ronda, que llega cuando la prueba dice. */
const numero = vi.hoisted(() => ({ llego: true, o: null as null | { sigue(): boolean; tarda(): void; tardaDemasiado(): void }, llega: (_: boolean): void => undefined }));
vi.mock("./numero-que-llego", () => ({
  yaLlegoElNumero: () => numero.llego,
  firmaQueLlego: () => null,
  traerElNumero: (_: number, o: { sigue(): boolean; tarda(): void; tardaDemasiado(): void }) => {
    numero.o = o;
    return new Promise<boolean>((r) => (numero.llega = r));
  },
}));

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
  internet.como = "bien";
  numero.llego = true;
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

  it("con la hora cumplida y sin el número, no ofrece ver el juego: lo espera, lo cuenta si tarda, y lo ofrece cuando llega", async () => {
    numero.llego = false;
    await sellar(["Ana", "Beto", "Caro"]);
    await vi.advanceTimersByTimeAsync(20_000);
    const linea = document.getElementById("draw-status") as HTMLElement;
    expect([boton().textContent, boton().disabled, boton().classList.contains("lista")]).toEqual([T.es.fetching, true, false]);
    expect(caja()).not.toBe(T.es.waitNow);
    expect(numero.o?.sigue()).toBe(true);
    numero.o?.tarda();
    // Lo dice la misma tecla: en una línea aparte tapaba a la gente. La línea queda para el lector de pantalla.
    expect([boton().textContent, boton().disabled]).toEqual(["Tarda un poco más. Sigo solo.", true]);
    expect([linea.textContent, linea.style.display, linea.className]).toEqual(["Tarda un poco más. Sigo solo.", "block", "txstatus sr-only"]);
    numero.llego = true;
    numero.llega(true);
    await vi.advanceTimersByTimeAsync(0);
    expect([boton().textContent, boton().disabled]).toEqual([T.es.draw, false]);
    expect(boton().dataset.i).toBe("draw");
    expect(linea.style.display).toBe("none");
    expect(caja()).toBe(T.es.waitNow);
  });

  it("si el número no llega porque se cortó internet, lo dice, y deja de decirlo cuando vuelve", async () => {
    numero.llego = false;
    await sellar(["Ana", "Beto", "Caro"]);
    await vi.advanceTimersByTimeAsync(20_000);
    const linea = document.getElementById("draw-status") as HTMLElement;
    internet.como = "sin";
    numero.o?.tarda();
    await vi.advanceTimersByTimeAsync(0);
    // El juego lo abre la persona: no dice que sigue solo.
    expect([boton().textContent, linea.textContent]).toEqual(Array(2).fill("No tenés internet. Espero a que vuelva."));
    internet.como = "bien";
    await vi.advanceTimersByTimeAsync(3_000);
    // Que tarda no se dice al volver: el número está por llegar.
    expect([boton().textContent, linea.style.display]).toEqual([T.es.fetching, "none"]);
    await vi.advanceTimersByTimeAsync(15_000);
    expect([boton().textContent, linea.textContent, linea.style.display]).toEqual([T.es.cortinaTarda, T.es.cortinaTarda, "block"]);
    numero.llego = true;
    numero.llega(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(linea.style.display).toBe("none");
  });

  it("si pasó demasiado, ofrece volver a probar, y si llega después vuelve a ofrecer el juego", async () => {
    numero.llego = false;
    await sellar(["Ana", "Beto", "Caro"]);
    await vi.advanceTimersByTimeAsync(20_000);
    numero.o?.tarda();
    numero.o?.tardaDemasiado();
    await vi.advanceTimersByTimeAsync(0);
    expect([boton().textContent, boton().disabled]).toEqual([T.es.drawRetry, false]);
    // Esto sí se lee arriba de la tecla: hay algo que tocar.
    expect(document.getElementById("draw-status")?.className).toBe("txstatus bad");
    numero.llego = true;
    numero.llega(true);
    await vi.advanceTimersByTimeAsync(0);
    expect([boton().textContent, boton().disabled]).toEqual([T.es.draw, false]);
  });

  it("si pasó demasiado y no hay internet, sigue diciendo eso y no ofrece un toque que no adelanta nada", async () => {
    numero.llego = false;
    internet.como = "sin";
    await sellar(["Ana", "Beto", "Caro"]);
    await vi.advanceTimersByTimeAsync(20_000);
    numero.o?.tarda();
    numero.o?.tardaDemasiado();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(document.getElementById("draw-status")?.textContent).toBe(T.es.numeroSinInternet);
    expect([boton().textContent, boton().disabled]).toEqual([T.es.numeroSinInternet, true]);
  });

  it("si nadie contesta dice eso, y no que no hay internet", async () => {
    numero.llego = false;
    internet.como = "mudo";
    await sellar(["Ana", "Beto", "Caro"]);
    await vi.advanceTimersByTimeAsync(20_000);
    numero.o?.tarda();
    await vi.advanceTimersByTimeAsync(0);
    expect([boton().textContent, document.getElementById("draw-status")?.textContent]).toEqual(Array(2).fill("Internet no contesta. Sigo probando."));
  });

  it("si el reloj estaba adelantado y el número todavía no nació, la espera que había empezado se deja y no dice que no llegó", async () => {
    numero.llego = false;
    // La hora se corrige con la cuenta ya terminada.
    let medido = (): void => undefined;
    const reloj = await import("../reloj-de-la-ronda");
    const medir = vi.spyOn(reloj, "medirElReloj").mockReturnValue(new Promise((r) => (medido = () => r(null as never))));
    try {
      await sellar(["Ana", "Beto", "Caro"]);
      const nace = Date.now();
      await vi.advanceTimersByTimeAsync(20_000);
      const linea = document.getElementById("draw-status") as HTMLElement, vieja = numero.o;
      vieja?.tarda();
      expect(linea.style.display).toBe("block");
      vi.setSystemTime(nace);
      medido();
      await vi.advanceTimersByTimeAsync(300);
      expect(boton().textContent).toBe(T.es.espMomento);
      expect([vieja?.sigue(), linea.style.display]).toEqual([false, "none"]);
      await vi.advanceTimersByTimeAsync(6_000);
      expect(linea.style.display).toBe("none");
    } finally {
      medir.mockRestore();
    }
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
