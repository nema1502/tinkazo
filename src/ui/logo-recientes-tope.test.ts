// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOPE_ORIGINAL } from "../logo-motor";
import type { Reciente } from "./logo-recientes";

/**
 * La imagen que se guarda para volver a editar no pasa de un mega: con ocho en Tus logos, el aparato no junta más de ocho.
 * Si por algún camino llega una más pesada (el archivo crudo de la cámara, cuando la copia reducida falló), la base no la
 * escribe: el renglón vale hasta cerrar el navegador.
 */

const r = (id: string, original: Blob): Reciente => ({
  id, usado: 1, confirmado: true, huella: "h" + id, original, mini: "data:image/webp;base64,", motor: 2,
  receta: { forma: "libre", fondo: "#ffffff", giro: 0, zoom: 1, x: 0, y: 0, v: 1 },
});

/** Una base de mentira: cada pedido sale bien y, después, su transacción se confirma, como en la de verdad. */
function baseDeMentira(): { datos: Map<string, unknown>; indexedDB: unknown } {
  const datos = new Map<string, unknown>();
  const pedido = (f: () => unknown, tx?: Record<string, unknown>): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    setTimeout(() => {
      q.result = f();
      (q.onsuccess as (() => void) | undefined)?.();
      if (tx) setTimeout(() => (tx.oncomplete as (() => void) | undefined)?.(), 0);
    }, 0);
    return q;
  };
  const db = {
    transaction: () => {
      const tx: Record<string, unknown> = {};
      tx.objectStore = () => ({
        getAll: () => pedido(() => [...datos.values()], tx),
        put: (x: { id: string }) => pedido(() => (datos.set(x.id, x), x.id), tx),
        delete: (id: string) => pedido(() => void datos.delete(id), tx),
      });
      return tx;
    },
  };
  return { datos, indexedDB: { open: () => pedido(() => db) } };
}

describe("el tope de la imagen guardada", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("una de más de un mega no se escribe, y avisa que no quedó", async () => {
    const b = baseDeMentira();
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect(await DB.poner(r("cruda", new Blob([new Uint8Array(TOPE_ORIGINAL + 1)])))).toBe(false);
    expect(b.datos.has("cruda")).toBe(false);
  });

  it("una de un mega justo sí", async () => {
    const b = baseDeMentira();
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect(await DB.poner(r("justa", new Blob([new Uint8Array(TOPE_ORIGINAL)])))).toBe(true);
    expect(b.datos.has("justa")).toBe(true);
  });
});
