import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64, huellaLogo, validarLogo, type Logo } from "./logo";
import { huerfanos } from "./ui/logo-recientes";

/**
 * Ningún archivo de logo queda guardado sin una forma de verlo y borrarlo, y ninguno se descarta mientras un sorteo sellado
 * lo necesita, aunque ese sorteo no quede en Mis sorteos (el ensayo) y aunque lo borren desde otra pestaña. Y lo guardado se
 * pide que no se borre solo donde el navegador no muestra un permiso.
 */

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (n: number): Logo => ({
  t: "image/png",
  b: aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(10 + n), ...u32(20), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...new Array(40 + n).fill(7)])),
});
const leido = (n: number) => validarLogo(png(n)) as NonNullable<ReturnType<typeof validarLogo>>;

/** Un `localStorage` de mentira, que dos módulos pueden compartir como dos pestañas. */
class Almacen {
  m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  get length(): number {
    return this.m.size;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
}

let alm: Almacen;
let G: typeof import("./logo-guardado");
beforeEach(async () => {
  alm = new Almacen();
  vi.stubGlobal("localStorage", alm);
  vi.stubGlobal("location", { search: "", origin: "https://tinkazo.app" });
  vi.resetModules();
  G = await import("./logo-guardado");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("el logo de un sorteo sellado que no queda en Mis sorteos", () => {
  it("sellar un ensayo marca su logo en uso: otra pestaña no lo borra, ni al borrarlo ni al guardar ocho más", async () => {
    const a = G.guardarLogo(leido(1));
    expect(G.logoParaSellar()).toBe(a.huella);
    G.quitarLogo();
    // Otra pestaña: el mismo localStorage, el módulo de cero.
    vi.resetModules();
    const otra = await import("./logo-guardado");
    otra.olvidarArchivo(a.huella);
    for (let n = 2; n <= 10; n++) otra.guardarLogo(leido(n));
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
  });

  it("la marca dura un día: después, el archivo se puede olvidar", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T20:00:00Z"));
    const a = G.guardarLogo(leido(1));
    G.logoParaSellar();
    G.quitarLogo();
    expect(G.huellasDeSorteos().has(a.huella)).toBe(true);
    vi.setSystemTime(new Date("2026-12-19T20:00:01Z"));
    expect(G.huellasDeSorteos().has(a.huella)).toBe(false);
    G.olvidarArchivo(a.huella);
    expect(G.logoPorHuella(a.huella)).toBeNull();
  });
});

describe("el tope de ocho cuenta los de Tus logos", () => {
  it("los ocultos que usa un sorteo no echan el archivo de un renglón que se ve", () => {
    vi.useFakeTimers();
    let t = Date.parse("2026-12-18T20:00:00Z");
    const tic = (): void => void vi.setSystemTime((t += 1000));
    tic();
    const ocultos = [1, 2, 3].map((n) => (tic(), G.guardarLogo(leido(n)).huella));
    alm.setItem("tinkazo.history.mainnet", JSON.stringify(ocultos.map((logo) => ({ logo }))));
    G.quitarLogo();
    for (const h of ocultos) G.olvidarArchivo(h);
    const visibles = [4, 5, 6, 7, 8, 9, 10, 11].map((n) => (tic(), G.guardarLogo(leido(n)).huella));
    const guardadas = G.huellasGuardadas();
    // Los ocho de Tus logos siguen con su archivo, y los tres que usa un sorteo también.
    for (const h of visibles) expect(guardadas.find((g) => g.huella === h)?.oculto).toBe(false);
    for (const h of ocultos) expect(guardadas.find((g) => g.huella === h)?.oculto).toBe(true);
    // Uno más de Tus logos echa al visible más viejo, nunca a uno oculto que un sorteo usa.
    tic();
    G.guardarLogo(leido(12));
    expect(G.logoPorHuella(visibles[0])).toBeNull();
    for (const h of ocultos) expect(G.logoPorHuella(h)).not.toBeNull();
  });

  it("los ocultos tienen su propio tope de ocho: el más viejo sale", () => {
    vi.useFakeTimers();
    let t = Date.parse("2026-12-18T20:00:00Z");
    const tic = (): void => void vi.setSystemTime((t += 1000));
    // Ocho que usa un sorteo pasan a ocultos, y después uno más: nueve ocultos.
    const ocultos = Array.from({ length: 9 }, (_, i) => (tic(), huellaLogo(leido(i + 1).logo)));
    alm.setItem("tinkazo.history.mainnet", JSON.stringify(ocultos.map((logo) => ({ logo }))));
    for (let i = 0; i < 8; i++) (tic(), G.guardarLogo(leido(i + 1)));
    G.quitarLogo();
    for (const h of ocultos.slice(0, 8)) G.olvidarArchivo(h);
    tic();
    G.guardarLogo(leido(9));
    G.quitarLogo();
    G.olvidarArchivo(ocultos[8]!);
    expect(G.huellasGuardadas().filter((g) => g.oculto)).toHaveLength(9);
    tic();
    G.guardarLogo(leido(20));
    const guardadas = G.huellasGuardadas();
    expect(guardadas.filter((g) => g.oculto)).toHaveLength(8);
    expect(G.logoPorHuella(ocultos[0])).toBeNull();
  });
});

describe("los archivos sin renglón en Tus logos", () => {
  it("uno que se borra de Tus logos y usa un sorteo queda oculto, y se olvida cuando ya ningún sorteo lo usa", () => {
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    alm.setItem("tinkazo.history.mainnet", JSON.stringify([{ logo: a.huella }]));
    G.olvidarArchivo(a.huella);
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
    const guardadas = G.huellasGuardadas();
    expect(guardadas.find((g) => g.huella === a.huella)?.oculto).toBe(true);
    // Mientras el sorteo lo usa, no vuelve a Tus logos y no se olvida.
    expect(huerfanos(guardadas, [], null, G.huellasDeSorteos())).toEqual({ filas: [b.huella], olvidar: [] });
    // Se borró el sorteo: ya nadie lo usa, y se olvida.
    alm.removeItem("tinkazo.history.mainnet");
    expect(huerfanos(G.huellasGuardadas(), [], null, G.huellasDeSorteos()).olvidar).toEqual([a.huella]);
  });

  it("los de antes de la ventana, o los que la base no pudo escribir, llevan su renglón y se pueden borrar", () => {
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    G.quitarLogo();
    const r = huerfanos(G.huellasGuardadas(), [{ huella: a.huella }], null, G.huellasDeSorteos());
    expect(r).toEqual({ filas: [b.huella], olvidar: [] });
  });

  it("el puesto siempre lleva su renglón, aunque esté oculto de antes", () => {
    const g = [{ huella: "p".repeat(22), oculto: true }];
    expect(huerfanos(g, [], "p".repeat(22), new Set())).toEqual({ filas: ["p".repeat(22)], olvidar: [] });
  });

  it("Deshacer después de borrar lo vuelve a mostrar", () => {
    const a = G.guardarLogo(leido(1));
    alm.setItem("tinkazo.history.mainnet", JSON.stringify([{ logo: a.huella }]));
    G.quitarLogo();
    G.olvidarArchivo(a.huella);
    expect(G.huellasGuardadas()[0]?.oculto).toBe(true);
    G.guardarLogo(leido(1), false);
    expect(G.huellasGuardadas()[0]?.oculto).toBe(false);
    G.olvidarArchivo(a.huella);
    G.ponerGuardado(a.huella);
    expect(G.huellasGuardadas()[0]?.oculto).toBe(false);
  });
});

describe("un logo borrado que un sorteo usa no queda para siempre", () => {
  it("cuando se borra el sorteo, se olvida al abrir la página, sin abrir la ventana", () => {
    const a = G.guardarLogo(leido(1));
    G.guardarLogo(leido(2));
    alm.setItem("tinkazo.history.mainnet", JSON.stringify([{ logo: a.huella }]));
    G.olvidarArchivo(a.huella);
    expect(G.huellasGuardadas().find((g) => g.huella === a.huella)?.oculto).toBe(true);
    // Mientras el sorteo está, barrer no lo toca.
    G.barrerOcultos();
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
    alm.removeItem("tinkazo.history.mainnet");
    G.barrerOcultos();
    expect(G.logoPorHuella(a.huella)).toBeNull();
    // Los que se ven en Tus logos no se barren: solo los ocultos.
    expect(G.huellasGuardadas()).toHaveLength(1);
  });

  it("el de un ensayo se olvida pasado el día, también al guardar otro logo", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T20:00:00Z"));
    const a = G.guardarLogo(leido(1));
    G.logoParaSellar();
    G.quitarLogo();
    G.olvidarArchivo(a.huella);
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-19T20:00:01Z"));
    G.guardarLogo(leido(2));
    expect(G.logoPorHuella(a.huella)).toBeNull();
  });

  it("borrar otro de Tus logos también barre los ocultos que ya nadie usa", () => {
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    G.guardarLogo(leido(3));
    alm.setItem("tinkazo.history.mainnet", JSON.stringify([{ logo: a.huella }]));
    G.olvidarArchivo(a.huella);
    alm.removeItem("tinkazo.history.mainnet");
    G.olvidarArchivo(b.huella);
    expect(G.logoPorHuella(a.huella)).toBeNull();
    expect(G.logoPorHuella(b.huella)).toBeNull();
  });
});

describe("pedir que el navegador no borre lo guardado", () => {
  const nav = (userAgent: string) => {
    const persist = vi.fn(async () => true);
    return { n: { userAgent, storage: { persist } }, persist };
  };

  it("en Firefox no se pide: mostraría un permiso al lado de Listo", () => {
    const { n, persist } = nav("Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0");
    expect(G.pedirQuedarse(n)).toBe(false);
    expect(persist).not.toHaveBeenCalled();
  });

  it("donde el navegador lo decide en silencio, sí", () => {
    const { n, persist } = nav("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36");
    expect(G.pedirQuedarse(n)).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(G.pedirQuedarse({ userAgent: "x" })).toBe(false);
  });
});
