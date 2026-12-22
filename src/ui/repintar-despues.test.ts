import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIRAR_EL_MOMENTO_MS } from "./al-salir-del-momento";
import { crearRepintado } from "./repintar-despues";

/** El repintado que queda para después: uno solo a la vez, nunca en el momento del sorteo, y se puede cancelar. */

let enElMomento = false;
const repintar = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  enElMomento = false;
  repintar.mockReset();
});
afterEach(() => void vi.useRealTimers());

describe("crearRepintado", () => {
  it("repinta después de lo pedido, una vez", () => {
    crearRepintado(() => enElMomento, repintar).pedir(2_500);
    vi.advanceTimersByTime(2_499);
    expect(repintar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(repintar).toHaveBeenCalledTimes(1);
  });

  it("sin espera y fuera del momento, enseguida", () => {
    crearRepintado(() => enElMomento, repintar).pedir();
    expect(repintar).toHaveBeenCalledTimes(1);
  });

  it("dentro del momento espera a que termine, y varios pedidos son un solo repintado", () => {
    const r = crearRepintado(() => enElMomento, repintar);
    enElMomento = true;
    for (let i = 0; i < 3; i++) {
      r.pedir(2_500);
      vi.advanceTimersByTime(3_000);
    }
    vi.advanceTimersByTime(10 * MIRAR_EL_MOMENTO_MS);
    expect(repintar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    enElMomento = false;
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    expect(repintar).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancelado no repinta ni deja nada mirando, antes de la espera o esperando el momento", () => {
    const r = crearRepintado(() => enElMomento, repintar);
    r.pedir(2_500);
    r.cancelar();
    expect(vi.getTimerCount()).toBe(0);
    enElMomento = true;
    r.pedir();
    expect(vi.getTimerCount()).toBe(1);
    r.cancelar();
    expect(vi.getTimerCount()).toBe(0);
    enElMomento = false;
    vi.advanceTimersByTime(10 * MIRAR_EL_MOMENTO_MS);
    expect(repintar).not.toHaveBeenCalled();
  });
});
