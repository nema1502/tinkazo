// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * De dónde venía la persona cuando se abre Entrar. Si la ventana no bajó, la página se recarga y la abre sola: en la página nueva nadie tocó
 * nada todavía, y tiene que saberse igual que venía de tocar Sortear, porque ahí el saludo no sale.
 */
type Enganche = typeof import("./enganche");
/** Otra carga de la página: el módulo empieza de cero, y lo de la pestaña sigue. */
async function otraCarga(): Promise<Enganche> {
  vi.resetModules();
  document.body.innerHTML = '<button id="tecla"><span>Sortear</span></button><button id="abre">Entrar</button><div class="wallet-notice bad"><button id="aviso">Probar de nuevo</button></div><div id="seal-status"><button id="otra-cuenta">Usar otra cuenta</button></div>';
  const e = await import("./enganche");
  e.oirLosToques();
  return e;
}
const toca = (id: string): void => document.getElementById(id)?.click();

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("si la persona venía de Sortear", () => {
  it("se sabe después de recargar para entrar, una sola vez", async () => {
    let e = await otraCarga();
    document.querySelector<HTMLElement>("#tecla span")?.click();
    toca("aviso");
    expect(e.vieneDeLaTecla()).toBe(true);
    e.recordarSiVieneDeLaTecla();
    e = await otraCarga();
    expect(e.vieneDeLaTecla()).toBe(true);
    e = await otraCarga();
    expect(e.vieneDeLaTecla()).toBe(false);
  });

  it("los botones del error del sello siguen ese camino: Usar otra cuenta no es venir de otro lado", async () => {
    const e = await otraCarga();
    toca("tecla");
    toca("otra-cuenta");
    expect(e.vieneDeLaTecla()).toBe(true);
  });

  it("si venía de otro lado, o toca otra cosa en la página nueva, no", async () => {
    let e = await otraCarga();
    toca("abre");
    e.recordarSiVieneDeLaTecla();
    e = await otraCarga();
    expect(e.vieneDeLaTecla()).toBe(false);
    toca("tecla");
    e.recordarSiVieneDeLaTecla();
    e = await otraCarga();
    toca("abre");
    expect(e.vieneDeLaTecla()).toBe(false);
  });

  it("sin almacenamiento la página sigue", async () => {
    const e = await otraCarga();
    toca("tecla");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("no hay lugar"); });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("cerrado"); });
    expect(() => e.recordarSiVieneDeLaTecla()).not.toThrow();
    await expect(otraCarga()).resolves.toBeDefined();
  });
});
