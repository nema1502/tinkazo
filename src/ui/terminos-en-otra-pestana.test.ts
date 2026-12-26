// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { T } from "../i18n";
import { setLang } from "../idioma";
import { PT } from "../idiomas/pt";
import { type ControlDelCupon, iniciarCuponDelEnlace } from "./cupon-enlace";
import { decirQueGano } from "./noticia-del-premio";

/**
 * Los términos que se aceptan al entrar abren en otra pestaña: nadie sale de donde estaba, y el lector de pantalla lo escucha
 * adentro del enlace. El enlace del pie queda como los demás del pie, en la misma pestaña.
 */

/** El enlace de los términos de `donde`, con lo que hace falta para no sacar a nadie de donde estaba. */
function mirar(donde: ParentNode, dicho: string): void {
  const a = donde.querySelector<HTMLAnchorElement>('a[href="/terminos.html"]');
  expect(a?.getAttribute("target")).toBe("_blank");
  expect(a?.getAttribute("rel")).toBe("noopener");
  expect(a?.querySelector(".sr-only")?.textContent).toBe(dicho);
}

const DICHO = { es: " (en otra pestaña)", en: " (in a new tab)", pt: " (em outra aba)" } as const;

let cupon: ControlDelCupon | null = null;
beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = "<header></header><main></main>";
});
afterEach(() => {
  cupon?.detener();
  cupon = null;
  setLang("es");
});

describe("los términos abren en otra pestaña", () => {
  it("en el texto de entrar, en los tres idiomas de la portada", () => {
    const textos = [
      [T.es.entrarTerminos, DICHO.es],
      [T.en.entrarTerminos, DICHO.en],
      [PT.entrarTerminos, DICHO.pt],
    ] as const;
    for (const [texto, dicho] of textos) mirar(new DOMParser().parseFromString(String(texto), "text/html"), dicho);
  });

  it("en el HTML de la portada, igual que en el diccionario, y el del pie sigue en la misma pestaña", () => {
    const doc = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
    const lineas = [...doc.querySelectorAll<HTMLElement>('[data-i-html="entrarTerminos"]')];
    expect(lineas).toHaveLength(3);
    for (const l of lineas) {
      expect(l.innerHTML).toBe(T.es.entrarTerminos);
      mirar(l, DICHO.es);
    }
    expect(doc.querySelector('footer a[href="/terminos.html"]')?.hasAttribute("target")).toBe(false);
  });

  it("en la franja del cupón", () => {
    cupon = iniciarCuponDelEnlace({
      activo: true,
      enApp: false,
      almacen: sessionStorage,
      direccion: () => ({ origen: "https://tinkazo.app", ruta: "/", busqueda: "?red=oficial", fragmento: "#cupon=K7M29QXA4HTR" }),
      reemplazar: () => undefined,
      sesion: () => null,
      ocupada: () => false,
      entrar: () => undefined,
      claveDeEntrar: () => "ctaHero",
      conTerminos: () => true,
      copiar: () => Promise.resolve(true),
      insertar: (el) => document.body.prepend(el),
      abrir: { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", ir: () => undefined, copiar: () => Promise.resolve(true), seFue: () => Promise.resolve(true) },
    });
    const franja = document.querySelector(".cupon-franja-terminos");
    expect(franja).not.toBeNull();
    mirar(franja as Element, DICHO.es);
  });

  it("en la noticia de que ganaste, en español y en inglés", () => {
    for (const l of ["es", "en"] as const) {
      setLang(l);
      decirQueGano(() => undefined);
      mirar(document.querySelector(".in-gano-terminos") as Element, DICHO[l]);
    }
  });
});
