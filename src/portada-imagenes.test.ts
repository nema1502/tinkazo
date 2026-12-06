// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * Las imágenes de la portada en dos tamaños (issue #267). Las de la grilla de El show traen su versión de 360x203 junto
 * a la de 640x360 y el navegador elige con `srcset` y `sizes`. Las de las dos puertas no: en el celular reusan la de 640
 * que ya bajó la grilla (con la chica se bajaban unos 15 KB de más) y en la pantalla grande se ven a 463 px, donde va
 * la de 640 igual. La imagen grande de arriba se pide primero.
 */
const html = readFileSync("index.html", "utf8");

const imagenes = (): HTMLImageElement[] => [...document.querySelectorAll<HTMLImageElement>('img[src^="/juegos/portada/"]')];

beforeEach(() => {
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
});

describe("las imágenes de la portada en dos tamaños", () => {
  it("son doce lugares, la grilla de diez juegos y las dos puertas, cada uno con su versión oscura y clara", () => {
    expect(imagenes()).toHaveLength(24);
    expect(document.querySelectorAll("#juegos .pj-img")).toHaveLength(20);
    expect(document.querySelectorAll(".puertas .puerta-media .pj-img")).toHaveLength(4);
  });

  it("las de la grilla ofrecen la chica de 360 y la de 640, y la chica existe", () => {
    for (const img of document.querySelectorAll<HTMLImageElement>("#juegos .pj-img")) {
      const src = img.getAttribute("src") ?? "";
      const chica = src.replace(/(-light)?\.webp$/, "-360$1.webp");
      expect(img.getAttribute("srcset"), src).toBe(`${chica} 360w, ${src} 640w`);
      expect(existsSync(`public${chica}`), chica).toBe(true);
      // La de 640 sigue siendo la de base, con su ancho y su alto, diferida.
      expect(img.getAttribute("width"), src).toBe("640");
      expect(img.getAttribute("height"), src).toBe("360");
      expect(img.getAttribute("loading"), src).toBe("lazy");
      expect(img.getAttribute("decoding"), src).toBe("async");
    }
  });

  it("las de las puertas van sin srcset, con la misma de 640 que la grilla, para no bajarla dos veces", () => {
    const grilla = new Set([...document.querySelectorAll<HTMLImageElement>("#juegos .pj-img")].map((i) => i.getAttribute("src")));
    for (const img of document.querySelectorAll<HTMLImageElement>(".puertas .pj-img")) {
      expect(img.hasAttribute("srcset"), img.getAttribute("src") ?? "").toBe(false);
      expect(img.hasAttribute("sizes"), img.getAttribute("src") ?? "").toBe(false);
      expect(grilla.has(img.getAttribute("src")), img.getAttribute("src") ?? "").toBe(true);
    }
  });

  it("las de la grilla dicen el ancho al que se ven: media fila en el celular y un quinto, hasta 175 px, en la pantalla grande", () => {
    for (const img of document.querySelectorAll<HTMLImageElement>("#juegos .pj-img")) {
      expect(img.getAttribute("sizes")).toBe("(max-width: 759px) calc(50vw - 46px), 175px");
    }
  });

  it("la imagen grande de arriba se pide primero y sin diferir", () => {
    const img = document.querySelector<HTMLImageElement>(".hero-shot picture img");
    expect(img?.getAttribute("fetchpriority")).toBe("high");
    expect(img?.getAttribute("loading")).toBeNull();
  });
});
