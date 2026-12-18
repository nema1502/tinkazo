// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Una foto de cámara en el celular. El tope de puntos de un aparato táctil (36 millones) frenaba como Muy pesada una foto
 * de 48 millones, aunque el navegador sabe achicarla al abrirla sin pedir la memoria de la foto entera. Ahora se abre ya
 * achicada a 2048 de lado. Donde el navegador no sabe achicar al abrir, se frena como antes, sin decodificarla entera.
 */

// El Blob de jsdom no trae arrayBuffer: se lee como en un navegador viejo.
if (!Blob.prototype.arrayBuffer)
  Blob.prototype.arrayBuffer = function (this: Blob): Promise<ArrayBuffer> {
    return new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result as ArrayBuffer);
      r.readAsArrayBuffer(this);
    });
  };

/** Lo que mide cada archivo de mentira, para que el navegador de mentira lo abra con esas medidas. */
const MEDIDAS = new WeakMap<Blob, [number, number]>();
/** Un PNG que en su cabecera dice medir `w` x `h`. */
function png(w: number, h: number): Blob {
  const b = new Uint8Array(33), v = new DataView(b.buffer);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  v.setUint32(16, w);
  v.setUint32(20, h);
  const f = new Blob([b], { type: "image/png" });
  MEDIDAS.set(f, [w, h]);
  return f;
}

/** Lo que el navegador hace con cada pedido de abrir: con achicar, sin achicar. */
let pedidos: Array<{ fuente: unknown; op?: ImageBitmapOptions }> = [];
function navegador(sabeAchicar: boolean, tactil = true): void {
  pedidos = [];
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: tactil && /coarse/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("createImageBitmap", async (fuente: Blob | HTMLCanvasElement, op?: ImageBitmapOptions) => {
    pedidos.push({ fuente, ...(op ? { op } : {}) });
    const base = fuente instanceof Blob ? (MEDIDAS.get(fuente) ?? [1, 1]) : [(fuente as HTMLCanvasElement).width, (fuente as HTMLCanvasElement).height];
    let [w, h] = base as [number, number];
    if (sabeAchicar && op?.resizeWidth) [w, h] = [op.resizeWidth, op.resizeHeight ?? Math.round((h * op.resizeWidth) / w)];
    else if (sabeAchicar && op?.resizeHeight) [w, h] = [Math.round((w * op.resizeHeight) / h), op.resizeHeight];
    return { width: w, height: h, close() {} } as unknown as ImageBitmap;
  });
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe("una foto de 48 millones de puntos en un celular", () => {
  it("se abre ya achicada a 2048 de lado, no se frena como Muy pesada", async () => {
    navegador(true);
    const M = await import("./logo-motor");
    const a = await M.abrir(png(8000, 6000));
    expect(Math.max(a.w, a.h)).toBe(M.LIMITE.original);
    const delArchivo = pedidos.filter((p) => p.fuente instanceof Blob);
    expect(delArchivo).toHaveLength(1);
    expect(delArchivo[0]?.op?.resizeWidth ?? delArchivo[0]?.op?.resizeHeight).toBe(M.LIMITE.original);
  });

  it("parada, se achica por el lado largo", async () => {
    navegador(true);
    const M = await import("./logo-motor");
    const a = await M.abrir(png(6000, 8000));
    expect(a.h).toBe(M.LIMITE.original);
    expect(a.w).toBeLessThan(a.h);
  });

  it("donde el navegador no sabe achicar al abrir, se frena como antes y no se decodifica entera", async () => {
    navegador(false);
    const M = await import("./logo-motor");
    await expect(M.abrir(png(8000, 6000))).rejects.toMatchObject({ motivo: "pesada" });
    expect(pedidos.filter((p) => p.fuente instanceof Blob)).toHaveLength(0);
  });

  it("más que el tope de una computadora sigue siendo Muy pesada, también en el celular", async () => {
    navegador(true);
    const M = await import("./logo-motor");
    await expect(M.abrir(png(12000, 9000))).rejects.toMatchObject({ motivo: "pesada" });
    expect(pedidos.filter((p) => p.fuente instanceof Blob)).toHaveLength(0);
  });

  it("una foto que entra en el tope del celular se abre entera, como siempre", async () => {
    navegador(true);
    const M = await import("./logo-motor");
    const a = await M.abrir(png(4000, 3000));
    expect([a.w, a.h]).toEqual([4000, 3000]);
    expect(pedidos.filter((p) => p.fuente instanceof Blob)[0]?.op).toBeUndefined();
  });
});

describe("un logo grande que entra en el tope del celular", () => {
  it("de 6000 x 6000 (poco peso, mucha memoria) se abre ya achicado a 2048 de lado", async () => {
    navegador(true);
    const M = await import("./logo-motor");
    const a = await M.abrir(png(6000, 6000));
    expect(Math.max(a.w, a.h)).toBe(M.LIMITE.original);
  });

  it("en una computadora se abre entero, como siempre", async () => {
    navegador(true, false);
    const M = await import("./logo-motor");
    const a = await M.abrir(png(6000, 6000));
    expect([a.w, a.h]).toEqual([6000, 6000]);
  });
});

describe("una imagen pesada sin medidas que se sepan leer", () => {
  /** Más de 4 MB y una cabecera que no se entiende: no hay medidas antes de abrirla. */
  // Tampoco la etiqueta de imagen la sabe medir.
  class SinMedir {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    decoding = "";
    naturalWidth = 0;
    naturalHeight = 0;
    set src(_: string) {
      setTimeout(() => this.onerror?.(), 0);
    }
    removeAttribute(): void {}
  }
  const sinCabecera = (w: number, h: number): Blob => {
    vi.stubGlobal("Image", SinMedir);
    const f = new Blob([new Uint8Array(5 * 1048576)], { type: "image/png" });
    MEDIDAS.set(f, [w, h]);
    return f;
  };

  it("alta y angosta, se pide achicada por el alto y no queda más alta que 2048", async () => {
    navegador(true, false);
    const M = await import("./logo-motor");
    const a = await M.abrir(sinCabecera(1000, 40000));
    expect(a.h).toBe(M.LIMITE.original);
    expect(a.w).toBeLessThan(a.h);
    // Ningún pedido al archivo devolvió más de 2048 de lado largo pedido como ancho.
    for (const p of pedidos.filter((q) => q.fuente instanceof Blob)) expect(p.op?.resizeWidth ?? 0).toBeLessThanOrEqual(M.LIMITE.original);
    expect(pedidos.some((p) => p.fuente instanceof Blob && p.op?.resizeHeight === M.LIMITE.original)).toBe(true);
  });

  it("ancha, se pide achicada por el ancho", async () => {
    navegador(true, false);
    const M = await import("./logo-motor");
    const a = await M.abrir(sinCabecera(8000, 3000));
    expect(a.w).toBe(M.LIMITE.original);
  });
});
