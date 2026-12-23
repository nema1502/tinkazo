// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El lugar que espera un logo en las fotos de la muestra se va recién cuando la foto con el logo ya está pintada. Si no se pudo
 * dibujar, sigue ahí: quien edita su logo ve dónde va, y no una caja vacía.
 */

const h = vi.hoisted(() => ({ sale: true, frena: null as Promise<void> | null }));
vi.mock("./foto", () => ({
  fotosDeMuestra: async () => {
    await h.frena;
    if (!h.sale) throw new Error("no salió");
    return { cuadrada: document.createElement("canvas"), vertical: document.createElement("canvas") };
  },
}));
vi.mock("./compartir", () => ({ fotoDeSorteo: () => ({}) }));
vi.mock("./qr", () => ({ qrDataUrl: async () => null }));
vi.mock("../logo-apoyo", async (orig) => ({ ...(await orig<typeof import("../logo-apoyo")>()), mirarLogo: () => ({}) }));

HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: () => undefined })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

async function escena(): Promise<{ poner: (con: boolean) => Promise<void>; huecos: () => boolean[] }> {
  const { armar, fotoDe, poner } = await import("./logo-escenas");
  const caja = document.createElement("div") as HTMLElement & Parameters<typeof armar>[0];
  document.body.replaceChildren(caja);
  armar(caja, "foto");
  const fuente = document.createElement("canvas");
  return {
    huecos: () => [...caja.querySelectorAll<HTMLElement>(".foto-caja .lg")].map((e) => !e.hidden),
    poner: async (con) => {
      poner(caja, con ? { fuente, vivo: false } : null);
      // La misma foto que espera la escena: terminada, sigue lo que la escena hace con ella.
      await fotoDe(con ? fuente : null);
      await Promise.resolve();
    },
  };
}

beforeEach(() => {
  vi.resetModules();
  h.sale = true;
  h.frena = null;
});

describe("el hueco del logo en las fotos de la muestra", () => {
  it("está sin logo, se va con la foto pintada y vuelve si se lo quita", async () => {
    const e = await escena();
    await e.poner(false);
    expect(e.huecos()).toEqual([true, true]);
    await e.poner(true);
    expect(e.huecos()).toEqual([false, false]);
    await e.poner(false);
    expect(e.huecos()).toEqual([true, true]);
  });

  it("mientras la foto se dibuja se ve que está en camino, y al terminar no queda nada encima, tampoco si no salió", async () => {
    for (const sale of [true, false]) {
      vi.resetModules();
      h.sale = sale;
      let seguir = (): void => undefined;
      h.frena = new Promise((r) => (seguir = r));
      const e = await escena(), lista = e.poner(true), caja = document.body.firstElementChild!;
      expect(caja.classList.contains("dibujando")).toBe(true);
      seguir();
      await lista;
      await vi.waitFor(() => expect(caja.classList.contains("dibujando")).toBe(false));
    }
  });

  it("si la foto no se pudo dibujar, el hueco sigue a la vista", async () => {
    h.sale = false;
    const e = await escena();
    await e.poner(true);
    expect(e.huecos()).toEqual([true, true]);
  });
});
