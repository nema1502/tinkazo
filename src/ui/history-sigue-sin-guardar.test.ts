// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  vi.restoreAllMocks();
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

  it("avisa en la página cada vez que anota", () => {
    const oye = vi.fn();
    document.addEventListener("tinkazo:mis-sorteos", oye);
    remember(entrada({ porGrabar: true }));
    remember(entrada({ porGrabar: false }));
    document.removeEventListener("tinkazo:mis-sorteos", oye);
    expect(oye).toHaveBeenCalledTimes(2);
  });
});

describe("lo que sabe Mis sorteos de un sorteo (issue 690)", () => {
  it("distingue por guardar de ya guardado", () => {
    remember(entrada({ porGrabar: true }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("por-guardar");
    remember(entrada({ porGrabar: false, drawTx: "cd".repeat(32) }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("guardado");
  });

  it("sin la fila dice que no la tiene, y no que está guardado", () => {
    expect(estadoEnMisSorteos("aa", 100)).toBe("sin-fila");
    remember(entrada({ round: 101, porGrabar: true }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("sin-fila");
  });

  it("una fila en duda (lo grabado no coincide) no cuenta como guardado", () => {
    remember(entrada({ porGrabar: false, noCoincide: true }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("no-coincide");
  });

  it("una fila de antes, sin por guardar ni lo grabado, no lo da por guardado", () => {
    remember(entrada({}));
    expect(estadoEnMisSorteos("aa", 100)).not.toBe("guardado");
  });

  it("con el almacenamiento lleno, el sorteo anotado queda sin fila", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("lleno", "QuotaExceededError");
    });
    remember(entrada({ porGrabar: true }));
    expect(estadoEnMisSorteos("aa", 100)).toBe("sin-fila");
    expect(sigueSinGuardar("aa", 100)).toBe(false);
  });

  it("con el almacenamiento bloqueado, también", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError");
    });
    expect(estadoEnMisSorteos("aa", 100)).toBe("sin-fila");
  });
});
