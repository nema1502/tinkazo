import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64, huellaLogo, validarLogo, type Logo } from "./logo";
import { T } from "./i18n";

/**
 * Los logos que se borraron de Tus logos y quedan guardados sin mostrarse porque un sorteo los usa tienen un tope: cuando hay
 * más de ocho, al guardar otro logo se van los de uso más viejo hasta que quedan ocho, aunque un sorteo los use. Y cuando los
 * ocho de Tus logos los usa un sorteo, uno nuevo echa al más viejo del todo. Los términos lo dicen tal cual.
 */

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (n: number): Logo => ({
  t: "image/png",
  b: aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(10 + n), ...u32(20), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...new Array(40 + n).fill(7)])),
});
const leido = (n: number) => validarLogo(png(n)) as NonNullable<ReturnType<typeof validarLogo>>;
const huella = (n: number): string => huellaLogo(leido(n).logo);

/** Un `localStorage` de mentira. */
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
let t = 0;
/** Un segundo más en el reloj: cada logo guardado queda con su propio momento de uso. */
const tic = (): void => void vi.setSystemTime((t += 1000));

beforeEach(async () => {
  alm = new Almacen();
  vi.stubGlobal("localStorage", alm);
  vi.stubGlobal("location", { search: "", origin: "https://tinkazo.app" });
  vi.useFakeTimers();
  t = Date.parse("2026-12-18T20:00:00Z");
  vi.setSystemTime(t);
  vi.resetModules();
  G = await import("./logo-guardado");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Sorteos de Mis sorteos que llevan estos logos. */
const sorteosCon = (ns: number[]): void => alm.setItem("tinkazo.history.mainnet", JSON.stringify(ns.map((n) => ({ logo: huella(n) }))));

/** Guarda el logo `n` y lo borra con la cruz: como un sorteo lo usa, queda guardado sin mostrarse. */
const guardarYBorrar = (n: number): void => {
  tic();
  const h = G.guardarLogo(leido(n)).huella;
  G.quitarLogo();
  G.olvidarArchivo(h);
};

const ocultas = (): string[] => G.huellasGuardadas().filter((g) => g.oculto).map((g) => g.huella);

describe("el tope de los logos que se guardan sin mostrarse", () => {
  it("con nueve que usan sorteos, guardar otro logo echa al de uso más viejo, y su sorteo queda sin logo", () => {
    const nueve = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    sorteosCon(nueve);
    for (const n of nueve) guardarYBorrar(n);
    // Borrar con la cruz no recorta: quedan los nueve, cada sorteo con su logo.
    expect(ocultas()).toHaveLength(9);
    for (const n of nueve) expect(G.logoPorHuella(huella(n)), `logo ${n}`).not.toBeNull();

    tic();
    const nuevo = G.guardarLogo(leido(20)).huella;
    // Se va el 1, el de uso más viejo, aunque un sorteo lo use: ese sorteo se vuelve a compartir sin logo.
    expect(G.logoPorHuella(huella(1))).toBeNull();
    expect(G.huellasDeSorteos().has(huella(1))).toBe(true);
    // Quedan ocho sin mostrarse, del 2 al 9, y el nuevo a la vista.
    expect(ocultas().sort()).toEqual(nueve.slice(1).map(huella).sort());
    expect(G.huellasGuardadas().find((g) => g.huella === nuevo)?.oculto).toBe(false);
  });

  it("cuenta el último uso, no el orden en que se borraron", () => {
    const nueve = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    sorteosCon(nueve);
    // El 5 se guardó primero de todos: es el de uso más viejo aunque se borre en el medio.
    tic();
    G.guardarLogo(leido(5));
    G.quitarLogo();
    for (const n of nueve) {
      if (n === 5) G.olvidarArchivo(huella(5));
      else guardarYBorrar(n);
    }
    expect(ocultas()).toHaveLength(9);
    tic();
    G.guardarLogo(leido(20));
    expect(G.logoPorHuella(huella(5))).toBeNull();
    for (const n of nueve.filter((x) => x !== 5)) expect(G.logoPorHuella(huella(n)), `logo ${n}`).not.toBeNull();
  });

  it("con más de nueve, al guardar otro se van los más viejos hasta que quedan ocho", () => {
    const once = Array.from({ length: 11 }, (_, i) => i + 1);
    sorteosCon(once);
    // Cada logo guardado recorta, así que se guardan antes de borrarlos: ocho, se borran, tres más, y se borran.
    for (const n of once.slice(0, 8)) (tic(), G.guardarLogo(leido(n)));
    G.quitarLogo();
    for (const n of once.slice(0, 8)) G.olvidarArchivo(huella(n));
    for (const n of once.slice(8)) (tic(), G.guardarLogo(leido(n)));
    G.quitarLogo();
    for (const n of once.slice(8)) G.olvidarArchivo(huella(n));
    expect(ocultas()).toHaveLength(11);
    tic();
    G.guardarLogo(leido(20));
    expect(ocultas().sort()).toEqual(once.slice(3).map(huella).sort());
    for (const n of [1, 2, 3]) expect(G.logoPorHuella(huella(n)), `logo ${n}`).toBeNull();
  });

  it("si los ocho de Tus logos los usa un sorteo, uno nuevo echa al más viejo del todo, sin guardarlo oculto", () => {
    const ocho = [1, 2, 3, 4, 5, 6, 7, 8];
    sorteosCon(ocho);
    for (const n of ocho) (tic(), G.guardarLogo(leido(n)));
    tic();
    G.guardarLogo(leido(20));
    expect(G.logoPorHuella(huella(1))).toBeNull();
    expect(ocultas()).toEqual([]);
    for (const n of ocho.slice(1)) expect(G.logoPorHuella(huella(n)), `logo ${n}`).not.toBeNull();
  });

  it("los términos dicen ese tope y que el sorteo se vuelve a compartir sin logo, en español y en inglés", () => {
    const es = String(T.es.tmLogoB), en = String(T.en.tmLogoB);
    expect(es).toContain("Los que guarda sin mostrar también tienen un tope: si hay más de ocho, al guardar otro logo se van los más viejos hasta que quedan ocho.");
    expect(es).toContain("Si se va uno que un sorteo lleva, ese sorteo se vuelve a compartir sin logo.");
    expect(en).toContain("The ones it keeps without showing have a limit too: if there are more than eight, saving another logo makes the oldest ones go until eight are left.");
    expect(en).toContain("If one that a draw uses goes, that draw is shared again without a logo.");
  });
});
