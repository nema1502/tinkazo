// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Cuándo se pide otra vez una imagen que no bajó, y cuándo se deja de pedir. */
let m: typeof import("./otra-vez"), enLinea = true, seVe = true;
const escuchas = (): string[] => [vi.mocked(addEventListener).mock.calls, vi.mocked(document.addEventListener).mock.calls].flat().map(([que]) => String(que)).filter((que) => que === "online" || que === "visibilitychange");
const pestana = (visible: boolean): void => {
  seVe = visible;
  document.dispatchEvent(new Event("visibilitychange"));
};
/** Una imagen que nunca baja: cada pedido falla en el acto. Devuelve cuántas veces se la pidió de nuevo. */
function nuncaBaja(lugar?: Node): () => number {
  let vez = 0;
  const falla = (): void => m.enUnRato(() => (vez++, falla()), vez, lugar);
  falla();
  return () => vez;
}

beforeEach(async () => {
  [enLinea, seVe] = [true, true];
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => enLinea);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (seVe ? "visible" : "hidden"));
  vi.spyOn(globalThis, "addEventListener");
  vi.spyOn(document, "addEventListener");
  vi.resetModules();
  m = await import("./otra-vez");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("pedir otra vez lo que no bajó", () => {
  it("con el aparato en línea espera 3, 15 y 60 segundos, y después sigue cada 60 hasta gastar las diez", () => {
    const veces = nuncaBaja(), cuando: number[] = [];
    for (let s = 1, antes = 0; s <= 600; s++) {
      vi.advanceTimersByTime(1_000);
      if (veces() !== antes) cuando.push(s);
      antes = veces();
    }
    expect(cuando).toEqual([3, 18, 78, 138, 198, 258, 318, 378, 438, 498]);
  });

  it("no vuelven todos a la vez: cada espera se estira hasta un tercio, y nunca se acorta", () => {
    vi.mocked(Math.random).mockReturnValue(0.75);
    const veces = nuncaBaja();
    vi.advanceTimersByTime(3_749);
    expect(veces()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(veces()).toBe(1);
  });

  it("al volver a mirar la pestaña se pide en el acto, y no al dejar de mirarla ni sin conexión", () => {
    const veces = nuncaBaja();
    pestana(false);
    expect(veces()).toBe(0);
    pestana(true);
    expect(veces()).toBe(1);
    enLinea = false;
    pestana(true);
    // Sin conexión el reloj tampoco gasta pedidos.
    vi.advanceTimersByTime(600_000);
    expect(veces()).toBe(1);
    enLinea = true;
    dispatchEvent(new Event("online"));
    expect(veces()).toBe(2);
  });

  it("lo que ya se pidió por la conexión no se pide otra vez por su reloj", () => {
    const pedir = vi.fn();
    m.enUnRato(pedir, 0);
    dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(600_000);
    dispatchEvent(new Event("online"));
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("una imagen que no existe no se pide sin fin, y la que gastó las suyas se pide una más cada vez que vuelve la conexión", () => {
    const veces = nuncaBaja();
    for (let i = 0; i < 50; i++) pestana(true);
    vi.advanceTimersByTime(600_000);
    expect(veces()).toBe(m.VECES);
    for (let i = 1; i <= 3; i++) {
      dispatchEvent(new Event("online"));
      pestana(true);
      vi.advanceTimersByTime(600_000);
      expect(veces()).toBe(m.VECES + i);
    }
  });

  it("hay un solo oyente para todas", () => {
    for (let i = 0; i < 40; i++) nuncaBaja();
    vi.advanceTimersByTime(600_000);
    expect(escuchas().sort()).toEqual(["online", "visibilitychange"]);
  });

  it("lo que esperaba en una pantalla ya cerrada se suelta: ni se pide ni queda guardado", () => {
    const abierta = document.body.appendChild(document.createElement("div")), cerrada = document.body.appendChild(document.createElement("div")), [una, otra] = [vi.fn(), vi.fn()];
    m.enUnRato(una, 0, abierta);
    m.enUnRato(otra, 0, cerrada);
    cerrada.remove();
    // Con la próxima que espera ya se va de la lista: aunque vuelva a la página, nadie se acuerda de ella.
    m.enUnRato(() => undefined, 0, abierta);
    document.body.append(cerrada);
    vi.advanceTimersByTime(600_000);
    dispatchEvent(new Event("online"));
    expect([una, otra].map((f) => f.mock.calls.length)).toEqual([1, 0]);
  });

  it("si la pantalla se cierra mientras espera el reloj, tampoco se pide", () => {
    const lugar = document.body.appendChild(document.createElement("div")), veces = nuncaBaja(lugar);
    lugar.remove();
    vi.advanceTimersByTime(600_000);
    dispatchEvent(new Event("online"));
    expect(veces()).toBe(0);
  });
});
