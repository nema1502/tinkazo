// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * Las imágenes de la portada en dos tamaños (issue #267). Las de la grilla de El show traen su versión de 360x203 junto
 * a la de 640x360 y el navegador elige con `srcset` y `sizes`. Las de las dos puertas no: en la pantalla grande se ven a
 * 463 px, donde va la de 640, y en un celular de densidad 3 reusan la de 640 que ya baja la grilla de El show.
 * Con densidad 1 o 2 la grilla baja la de 360 y la puerta, la de 640. La imagen grande de arriba se pide primero.
 */
const html = readFileSync("index.html", "utf8");

const imagenes = (): HTMLImageElement[] => [...document.querySelectorAll<HTMLImageElement>('img[src^="/juegos/portada/"]')];

// Sale de .portada-juegos en src/styles.css: dos columnas por debajo de 760 px y cinco desde ahí.
const SIZES_GRILLA = "(max-width: 759px) calc(50vw - 46px), 246px";

/** Lee las medidas reales de un WebP para que un archivo renombrado no pase por otra versión. */
function webpSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  const invalid = () => new Error(`No se puede leer ${path}: no es un WebP válido`);
  if (bytes.length < 16 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") throw invalid();
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8 ") {
    if (bytes.length < 30) throw invalid();
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (bytes.length < 25) throw invalid();
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    if (bytes.length < 30) throw invalid();
    const uint24 = (offset: number) => bytes.readUIntLE(offset, 3);
    return { width: uint24(24) + 1, height: uint24(27) + 1 };
  }
  throw invalid();
}

beforeEach(() => {
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
});

describe("las imágenes de la portada en dos tamaños", () => {
  it("hay al menos siete tarjetas, dos imágenes por tarjeta de la grilla y cuatro en las puertas", () => {
    const tarjetas = document.querySelectorAll("#juegos .portada-juegos > a");
    const grilla = document.querySelectorAll("#juegos .pj-img");
    const puertas = document.querySelectorAll(".puertas .puerta-media .pj-img");
    expect(tarjetas.length).toBeGreaterThanOrEqual(7);
    expect(grilla).toHaveLength(tarjetas.length * 2);
    expect(puertas).toHaveLength(4);
    expect(imagenes()).toHaveLength(grilla.length + puertas.length);
  });

  it("cada tarjeta de la grilla guarda sus dos capturas en una caja, la que las recorta debajo del marco cuando crecen con el mouse", () => {
    const tarjetas = [...document.querySelectorAll("#juegos .portada-juegos > a")];
    expect(tarjetas.length).toBeGreaterThanOrEqual(7);
    for (const a of tarjetas) {
      const caja = a.firstElementChild;
      expect(caja?.matches("span.pj-caja"), a.getAttribute("href") ?? "").toBe(true);
      // Las dos capturas (la del tema oscuro y la del claro) y nada más: el nombre y el Ver demo quedan afuera de la caja.
      expect([...(caja?.children ?? [])].map((c) => c.className), a.getAttribute("href") ?? "").toEqual(["pj-img pj-osc", "pj-img pj-cla"]);
      expect(a.querySelectorAll(":scope > .pj-img"), a.getAttribute("href") ?? "").toHaveLength(0);
    }
  });

  it("las de la grilla ofrecen la chica de 360 y la de 640, con el tamaño real que anuncian", () => {
    for (const img of document.querySelectorAll<HTMLImageElement>("#juegos .pj-img")) {
      const src = img.getAttribute("src") ?? "";
      const chica = src.replace(/(-light)?\.webp$/, "-360$1.webp");
      expect(img.getAttribute("srcset"), src).toBe(`${chica} 360w, ${src} 640w`);
      expect(existsSync(`public${chica}`), chica).toBe(true);
      // El nombre no alcanza: la cabecera confirma el tamaño de cada candidato de srcset.
      expect(webpSize(`public${chica}`), chica).toEqual({ width: 360, height: 203 });
      expect(webpSize(`public${src}`), src).toEqual({ width: 640, height: 360 });
      // La de 640 sigue siendo la de base, con su ancho y su alto, diferida.
      expect(img.getAttribute("width"), src).toBe("640");
      expect(img.getAttribute("height"), src).toBe("360");
      expect(img.getAttribute("loading"), src).toBe("lazy");
      expect(img.getAttribute("decoding"), src).toBe("async");
    }
  });

  it("las de las puertas van sin srcset y con la misma de 640 que ofrece la grilla", () => {
    const grilla = new Set([...document.querySelectorAll<HTMLImageElement>("#juegos .pj-img")].map((i) => i.getAttribute("src")));
    for (const img of document.querySelectorAll<HTMLImageElement>(".puertas .pj-img")) {
      expect(img.hasAttribute("srcset"), img.getAttribute("src") ?? "").toBe(false);
      expect(img.hasAttribute("sizes"), img.getAttribute("src") ?? "").toBe(false);
      expect(grilla.has(img.getAttribute("src")), img.getAttribute("src") ?? "").toBe(true);
    }
  });

  it("las de la grilla dicen el ancho al que se ven: media fila en el celular y un quinto, hasta 175 px, en la pantalla grande", () => {
    for (const img of document.querySelectorAll<HTMLImageElement>("#juegos .pj-img")) {
      expect(img.getAttribute("sizes")).toBe(SIZES_GRILLA);
    }
  });

  it("la imagen grande de arriba se pide primero y sin diferir", () => {
    const img = document.querySelector<HTMLImageElement>(".hero-shot picture img");
    expect(img?.getAttribute("fetchpriority")).toBe("high");
    expect(img?.getAttribute("loading")).toBeNull();
  });
});
