import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOPE_DE_LA_CONSULTA_MS, estadoEnLaRed, mirarPagos, pedirElPago } from "./pago-portero";
import { TOPE_CUPO_MS, TOPE_PAGO_MS, crearPortero } from "./patrocinador";
import { xlmBalance } from "./wallet-lite";

/**
 * Los pedidos de red del pago, del sello y del saldo en un navegador sin `AbortSignal.timeout` (Safari anterior al 16): salen
 * igual, con su señal, y se cortan solos al cumplirse el plazo. El servidor de mentira no contesta nunca y suelta el pedido
 * solo cuando la señal se corta, como hace `fetch`. El reloj también es de mentira.
 */

const URL_DEL_PORTERO = "https://portero.example.org";
const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const HASH = "a".repeat(64);

const servidorMudo = vi.fn(
  (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
    new Promise((_, soltar) => {
      const senal = init?.signal;
      senal?.addEventListener("abort", () => soltar(senal.reason), { once: true });
    }),
);

/** El mismo servidor en Safari 15.0 a 15.3, donde `abort` ignora el motivo: el pedido termina con un `AbortError` cualquiera. */
const servidorMudoSinMotivo = vi.fn(
  (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
    new Promise((_, soltar) => {
      init?.signal?.addEventListener("abort", () => soltar(new DOMException("Fetch is aborted", "AbortError")), { once: true });
    }),
);

const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");

beforeEach(() => {
  vi.useFakeTimers();
  servidorMudo.mockClear();
  vi.stubGlobal("fetch", servidorMudo);
  Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
});
afterEach(() => {
  if (original) Object.defineProperty(AbortSignal, "timeout", original);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Cada pedido, su plazo y en qué termina cuando nadie contesta. El del sello deja pasar el corte: quien manda lo trata como "quizás llegó". */
const PEDIDOS: readonly { nombre: string; pedir: () => Promise<unknown>; plazo: number; termina: unknown }[] = [
  { nombre: "mirar los pagos de una cuenta", pedir: () => mirarPagos(URL_DEL_PORTERO, CUENTA), plazo: TOPE_CUPO_MS, termina: { tipo: "sin-respuesta" } },
  { nombre: "pedir el pago", pedir: () => pedirElPago(URL_DEL_PORTERO, "retiro", "AAAA"), plazo: TOPE_PAGO_MS, termina: { tipo: "sin-respuesta" } },
  { nombre: "buscar un pago en la red", pedir: () => estadoEnLaRed("mainnet", HASH), plazo: TOPE_DE_LA_CONSULTA_MS, termina: "no-se-sabe" },
  { nombre: "mandar el sello", pedir: () => crearPortero(URL_DEL_PORTERO).mandar("AAAA"), plazo: TOPE_PAGO_MS, termina: "TimeoutError" },
  { nombre: "leer el saldo", pedir: () => xlmBalance(CUENTA), plazo: 12_000, termina: -1 },
];

describe("sin AbortSignal.timeout, los pedidos salen con su plazo", () => {
  it.each(PEDIDOS)("$nombre", async ({ pedir, plazo, termina }) => {
    let final: unknown = "esperando";
    const listo = pedir().then(
      (r) => void (final = r),
      (e: unknown) => void (final = e instanceof DOMException ? e.name : e),
    );
    await vi.advanceTimersByTimeAsync(plazo - 1);
    expect(servidorMudo).toHaveBeenCalledTimes(1);
    const senal = servidorMudo.mock.calls[0]?.[1]?.signal;
    expect(senal).toBeInstanceOf(AbortSignal);
    expect(senal?.aborted).toBe(false);
    expect(final).toBe("esperando");

    await vi.advanceTimersByTimeAsync(1);
    await listo;
    expect(senal?.aborted).toBe(true);
    expect((senal?.reason as DOMException).name).toBe("TimeoutError");
    expect(final).toEqual(termina);
  });

  it.each(PEDIDOS)("$nombre, y termina igual si el navegador no conserva el motivo del corte", async ({ pedir, plazo, termina }) => {
    vi.stubGlobal("fetch", servidorMudoSinMotivo);
    const listo = pedir().catch((e: unknown) => (e instanceof DOMException ? e.name : e));
    await vi.advanceTimersByTimeAsync(plazo);
    expect(await listo).toEqual(termina === "TimeoutError" ? "AbortError" : termina);
  });
});
