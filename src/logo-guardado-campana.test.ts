// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64, huellaLogo, validarLogo, type LogoLeido } from "./logo";

/**
 * El logo de la empresa de una campaña se guarda solo para su sorteo: no queda puesto, no aparece en Tus logos, no echa a ninguno de los que
 * se ven ahí, y se olvida solo si ese sorteo nunca se hizo.
 */

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const leido = (n: number): LogoLeido =>
  validarLogo({ t: "image/png", b: aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(30 + n), ...u32(30), 8, 2, 0, 0, 0, 0, 0, 0, 0])) }) as LogoLeido;
const h = (n: number): string => huellaLogo(leido(n).logo);
let G: typeof import("./logo-guardado");

beforeEach(async () => {
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-25T20:00:00Z"));
  vi.resetModules();
  G = await import("./logo-guardado");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const tic = (ms = 1000): void => void vi.setSystemTime(Date.now() + ms);

describe("el logo de una campaña en este navegador", () => {
  it("no queda puesto, no sale en Tus logos y no avisa que cambió el logo", () => {
    G.guardarLogo(leido(1));
    const aviso = vi.fn();
    G.alCambiarLogo(aviso);
    expect(G.guardarParaUnSorteo(leido(2))).toBe(h(2));
    expect(aviso).not.toHaveBeenCalled();
    expect(G.logoActual()?.huella).toBe(h(1));
    expect(G.huellasGuardadas().filter((g) => !g.oculto).map((g) => g.huella)).toEqual([h(1)]);
    expect(G.logoPorHuella(h(2))).toEqual(leido(2).logo);
  });

  it("con los ocho de Tus logos ocupados, no echa a ninguno", () => {
    for (let i = 1; i <= 8; i++) (tic(), G.guardarLogo(leido(i)));
    tic();
    G.guardarParaUnSorteo(leido(20));
    expect(G.huellasGuardadas().filter((g) => !g.oculto)).toHaveLength(8);
    expect(G.logoPorHuella(h(20))).not.toBeNull();
  });

  it("si ese logo ya está en Tus logos, sigue ahí, y si está puesto, sigue puesto", () => {
    G.guardarLogo(leido(1));
    G.guardarParaUnSorteo(leido(1));
    expect(G.huellasGuardadas()).toMatchObject([{ huella: h(1), oculto: false }]);
    expect(G.logoActual()?.huella).toBe(h(1));
  });

  it("dura mientras se espera el sorteo, y si nunca se hizo se olvida al día siguiente", () => {
    G.guardarParaUnSorteo(leido(2));
    G.barrerOcultos();
    expect(G.logoPorHuella(h(2))).not.toBeNull();
    tic(G.DURA_EN_USO + 1000);
    G.barrerOcultos();
    expect(G.logoPorHuella(h(2))).toBeNull();
  });

  it("si un sorteo de Mis sorteos lo lleva, no se olvida", () => {
    G.guardarParaUnSorteo(leido(2));
    localStorage.setItem("tinkazo.history.testnet", JSON.stringify([{ logo: h(2) }]));
    tic(30 * G.DURA_EN_USO);
    G.barrerOcultos();
    expect(G.logoPorHuella(h(2))).not.toBeNull();
  });

  it("los guardados sin mostrar siguen siendo ocho como mucho, y sale el más viejo", () => {
    for (let i = 1; i <= 9; i++) (tic(), G.guardarParaUnSorteo(leido(i)));
    expect(G.huellasGuardadas()).toHaveLength(8);
    expect(G.logoPorHuella(h(1))).toBeNull();
    expect(G.logoPorHuella(h(9))).not.toBeNull();
  });

  it("sin lugar para guardarlo vale en esta página, y el puesto sigue guardado", () => {
    G.guardarLogo(leido(1));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("lleno", "QuotaExceededError");
    });
    expect(G.guardarParaUnSorteo(leido(2))).toBe(h(2));
    expect(G.logoPorHuella(h(2))).toEqual(leido(2).logo);
    expect(G.logoActual()?.huella).toBe(h(1));
  });

  it("al sellar, el que no está no va", () => {
    expect(G.usarEnUnSorteo(h(3))).toBeUndefined();
    expect(G.usarEnUnSorteo(undefined)).toBeUndefined();
    G.guardarParaUnSorteo(leido(3));
    expect(G.usarEnUnSorteo(h(3))).toBe(h(3));
  });
});
