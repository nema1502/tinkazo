// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as M from "./logo-motor";

/**
 * Lo que el motor del logo le pide a la memoria del aparato. Un SVG no puede llevar adentro una imagen enorme que se salte
 * el tope de puntos. La copia que se guarda para volver a editar no pasa de un mega, también donde el navegador no escribe
 * WebP (Safari). Los lienzos de una imagen que se reemplaza se sueltan.
 */

/** La cabecera de un PNG que dice medir `w` x `h`, en base64. */
function png64(w: number, h: number): string {
  const b = new Uint8Array(33), v = new DataView(b.buffer);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  v.setUint32(16, w);
  v.setUint32(20, h);
  return btoa(String.fromCharCode(...b));
}
const svg = (adentro: string): Document =>
  new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${adentro}</svg>`, "image/svg+xml");

describe("un SVG con una imagen adentro", () => {
  it("una imagen incrustada que dice medir 30000 de lado se frena como cualquier otra", async () => {
    const d = svg(`<image href="data:image/png;base64,${png64(30000, 30000)}" width="10" height="10"/>`);
    await expect(M.limpiarSvg(d, M.LIMITE.pixeles)).rejects.toMatchObject({ motivo: "pesada" });
    const x = svg(`<image xlink:href="data:image/png;base64,${png64(30000, 30000)}" width="10" height="10"/>`);
    await expect(M.limpiarSvg(x, M.LIMITE.pixeles)).rejects.toMatchObject({ motivo: "pesada" });
  });

  it("el tope se cuenta en suma: muchas imágenes por debajo del tope que juntas lo pasan se frenan", async () => {
    // Cada una mide 3000 x 3000 (9 millones de puntos, por debajo del tope), pero diez juntas son 90 millones.
    const una = `<image href="data:image/png;base64,${png64(3000, 3000)}" width="1" height="1"/>`;
    await expect(M.limpiarSvg(svg(una.repeat(10)), M.LIMITE.pixeles)).rejects.toMatchObject({ motivo: "pesada" });
    // Dos juntas, 18 millones, entran.
    const d = svg(una.repeat(2));
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    expect(d.querySelectorAll("image")).toHaveLength(2);
  });

  it("una imagen incrustada de tamaño razonable se queda", async () => {
    const d = svg(`<image href="data:image/png;base64,${png64(400, 200)}" width="10" height="10"/>`);
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    expect(d.querySelectorAll("image")).toHaveLength(1);
  });

  it("lo que no se puede medir sale: otro SVG adentro, una imagen sin cabecera legible o sin base64", async () => {
    const otro = btoa('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const d = svg(
      `<image href="data:image/svg+xml;base64,${otro}"/><image href="data:image/avif;base64,AAAAHGZ0eXBhdmlm"/>` +
        `<image href="data:image/png,%89PNG"/><image href="https://example.org/a.png"/><rect width="1" height="1"/>`,
    );
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    expect(d.querySelectorAll("image")).toHaveLength(0);
    expect(d.querySelectorAll("rect")).toHaveLength(1);
  });

  it("una imagen incrustada en el estilo no se decodifica: sale", async () => {
    const d = svg(
      `<style>.a{mask-image:url(data:image/png;base64,${png64(30000, 30000)})}</style>` +
        `<rect class="a" style="mask-image: url('data:image/png;base64,${png64(30000, 30000)}')" width="1" height="1"/>`,
    );
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    const texto = new XMLSerializer().serializeToString(d);
    expect(texto).not.toContain("data:image");
    expect(texto).toContain("<rect");
  });
});

describe("la copia que se guarda para volver a editar", () => {
  const original = HTMLCanvasElement.prototype.getContext, toBlob = HTMLCanvasElement.prototype.toBlob;
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = original;
    HTMLCanvasElement.prototype.toBlob = toBlob;
  });
  /** Un navegador de mentira: dibuja sin hacer nada y escribe un archivo de un byte por punto, del tipo que sabe escribir. */
  function navegador(escribe: (pedido: string) => string): void {
    HTMLCanvasElement.prototype.getContext = function () {
      return { drawImage() {}, imageSmoothingQuality: "low" } as unknown as CanvasRenderingContext2D;
    } as unknown as typeof original;
    HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, cb: BlobCallback, tipo?: string) {
      const t = escribe(tipo ?? "image/png");
      cb(new Blob([new Uint8Array(t === "image/webp" ? Math.floor((this.width * this.height) / 20) : this.width * this.height)], { type: t }));
    };
  }
  const abierta = (w: number, h: number, vectorial = false): M.Abierta => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return { src: c, w, h, vectorial };
  };

  it("donde el navegador no escribe WebP sale un PNG, y se achica hasta no pasar de un mega", async () => {
    navegador(() => "image/png");
    const b = await M.reducirOriginal(abierta(4000, 3000), new Blob([new Uint8Array(10)]));
    expect(b?.type).toBe("image/png");
    expect(b!.size).toBeLessThanOrEqual(M.TOPE_ORIGINAL);
  });

  it("donde escribe WebP queda a 2048 px, como antes", async () => {
    navegador((t) => t);
    const b = await M.reducirOriginal(abierta(4000, 3000), new Blob([new Uint8Array(10)]));
    expect(b?.type).toBe("image/webp");
    expect(b!.size).toBe(Math.floor((2048 * 1536) / 20));
  });

  it("un SVG chico se guarda tal cual, uno pesado se guarda redibujado", async () => {
    navegador((t) => t);
    const chico = new Blob([new Uint8Array(20_000)], { type: "image/svg+xml" });
    expect(await M.reducirOriginal(abierta(1200, 600, true), chico)).toBe(chico);
    const pesado = new Blob([new Uint8Array(2_500_000)], { type: "image/svg+xml" });
    const b = await M.reducirOriginal(abierta(1200, 600, true), pesado);
    expect(b).not.toBe(pesado);
    expect(b!.size).toBeLessThanOrEqual(M.TOPE_ORIGINAL);
  });
});

describe("la copia para volver a editar, con la imagen ya cerrada", () => {
  const original = HTMLCanvasElement.prototype.getContext, toBlob = HTMLCanvasElement.prototype.toBlob;
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = original;
    HTMLCanvasElement.prototype.toBlob = toBlob;
  });
  /** Una foto de cámara abierta como en el navegador: dibujarla después de cerrarla lanza, como un ImageBitmap cerrado. */
  function fotoQueSeCierra(w: number, h: number): M.Abierta {
    const src = { width: w, height: h, cerrada: false, close() { this.cerrada = true; } };
    HTMLCanvasElement.prototype.getContext = function () {
      return {
        imageSmoothingQuality: "low",
        drawImage(c: unknown) {
          if (c === src && src.cerrada) throw new DOMException("The image source is detached", "InvalidStateError");
        },
      } as unknown as CanvasRenderingContext2D;
    } as unknown as typeof original;
    // Escribe PNG (como Safari), un byte por punto: hacen falta varias vueltas para entrar en el tope.
    HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, cb: BlobCallback) {
      const ancho = this.width, alto = this.height;
      setTimeout(() => cb(new Blob([new Uint8Array(ancho * alto)], { type: "image/png" })), 0);
    };
    return { src: src as unknown as M.Abierta["src"], w, h, vectorial: false };
  }

  it("cerrar la imagen mientras se guarda la copia no rompe Listo: la copia entra en el tope igual", async () => {
    const a = fotoQueSeCierra(4000, 3000);
    const copia = M.reducirOriginal(a, new Blob([new Uint8Array(10)]));
    // Lo que hace la ventana al terminar de acomodar: suelta la imagen grande sin esperar la copia.
    M.cerrar(a);
    const b = await copia;
    expect(b).not.toBeNull();
    expect(b!.size).toBeLessThanOrEqual(M.TOPE_ORIGINAL);
  });

  it("si la copia no se puede dibujar, devuelve nada y no deja un rechazo: Listo usa su respaldo", async () => {
    const a = fotoQueSeCierra(4000, 3000);
    M.cerrar(a);
    await expect(M.reducirOriginal(a, new Blob([new Uint8Array(10)]))).resolves.toBeNull();
  });

  it("la ventana no deja la copia como un rechazo que Listo espera", () => {
    const ventana = readFileSync("src/ui/logo-ventana.ts", "utf8");
    expect(ventana).toMatch(/Motor\.reducirOriginal\(a, f\)\.catch\(\(\) => null\)/);
  });
});

describe("los lienzos de una imagen que se reemplaza", () => {
  it("soltarPreparado deja en cero la imagen entera, la tinta y el símbolo", () => {
    const c = (w: number): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { width: w, height: w });
    const p = { entera: c(1200), tinta: c(900), simbolo: { tinta: c(300), caja: [0, 0, 1, 1], info: {} } } as unknown as M.Preparado<M.Lienzo>;
    M.soltarPreparado(p);
    expect([p.entera.width, p.tinta.width, p.simbolo!.tinta.width]).toEqual([0, 0, 0]);
    expect(() => M.soltarPreparado(null)).not.toThrow();
  });

  it("el marco suelta la imagen anterior al cargar otra o al vaciarse, y la miniatura se dibuja antes", () => {
    const marco = readFileSync("src/ui/logo-marco.ts", "utf8");
    expect(marco).toMatch(/if \(p && p !== nueva\) Motor\.soltarPreparado\(p\);\s*\n\s*p = nueva;/);
    const ventana = readFileSync("src/ui/logo-ventana.ts", "utf8");
    // La miniatura de Tus logos se dibuja apenas se acomoda: si llega otra imagen antes de guardar, la anterior ya se soltó.
    expect(ventana).toMatch(/const r = Motor\.nuevo\(p\), mini = enMini\(p, r\);\s*\n\s*void guardar\.then/);
  });
});
