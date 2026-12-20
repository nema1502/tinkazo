// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Entry, estadoEnMisSorteos, remember, sigueSinGuardar } from "./history";

/**
 * El aviso del sorteo de antes que quedó sin guardar (`draw.ts`, issue 573) se va cuando Mis sorteos lo guarda por otro
 * camino. Mis sorteos avisa cada vez que anota algo, y dice si un sorteo sigue por guardar.
 */
const entrada = (over: Partial<Entry>): Entry => ({
  organizer: "GAAA",
  listHash: "aa",
  count: 10,
  numWinners: 1,
  round: 100,
  sealedAt: 1_000,
  prize: "",
  id: "7",
  winners: ["Ana"],
  ...over,
});

beforeEach(() => {
  localStorage.clear();
});

describe("Mis sorteos y el aviso del sorteo de antes", () => {
  it("dice si un sorteo sigue por guardar, y deja de decirlo cuando queda guardado", () => {
    expect(sigueSinGuardar("aa", 100)).toBe(false);
    remember(entrada({ porGrabar: true }));
    expect(sigueSinGuardar("aa", 100)).toBe(true);
    expect(sigueSinGuardar("aa", 101)).toBe(false);
    expect(sigueSinGuardar("bb", 100)).toBe(false);
    remember(entrada({ porGrabar: false, drawTx: "cd".repeat(32) }));
    expect(sigueSinGuardar("aa", 100)).toBe(false);
  });

  it("distingue guardado, falta y sin fila, también con el almacenamiento bloqueado (issue 621)", () => {
    expect(estadoEnMisSorteos("aa", 100)).toBe("sin-fila");
    remember(entrada({ porGrabar: true }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("falta");
    remember(entrada({ porGrabar: false }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("guardado");
    const leer = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    expect(estadoEnMisSorteos("aa", 100)).toBe("sin-fila");
    leer.mockRestore();
  });

  it("avisa en la página cada vez que anota", () => {
    const oye = vi.fn();
    document.addEventListener("tinkazo:mis-sorteos", oye);
    remember(entrada({ porGrabar: true }));
    remember(entrada({ porGrabar: false }));
    document.removeEventListener("tinkazo:mis-sorteos", oye);
    expect(oye).toHaveBeenCalledTimes(2);
  });
});
