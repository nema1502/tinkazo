// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { comisionTexto } from "./comision-texto";
import { costoDelRetiroTexto, pintarElCostoDelRetiro } from "./costo-del-retiro";
import { eventoTexto } from "./evento-texto";
import { pintarElEvento, pintarLaComision } from "./plata-de-la-pagina";
import { T } from "./i18n";
import { setLang, usarTextos } from "./idioma";
import { paginaConNumeros, textosConSusNumeros } from "./numeros-en-las-paginas-build";
import { cargaLaPlata } from "./plata-en-la-pagina";

/**
 * Los números de precios y términos, escritos al armar. Lo que se comprueba es que la persona no note nada: la página armada
 * dice lo mismo que la que arma el navegador con las funciones de siempre, letra por letra, en los dos idiomas. Los montos son
 * de prueba, distintos de los que se cobran.
 */

const RETIRO = { VITE_RETIRO_COSTO: "0.70", VITE_RETIRO_CUENTA: cuentaDePrueba(1) };
const COMISION = { ...RETIRO, VITE_COMISION_PB: "250", VITE_COMISION_MINIMO: "2.10", VITE_COMISION_CUENTA: cuentaDePrueba(2) };
const EVENTO = { ...COMISION, VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_PRECIO_CHICO: "4", VITE_EVENTO_PRECIO_GRANDE: "7.50" };
const CON_DOLARES = { ...EVENTO, VITE_EVENTO_CON_DOLARES: "1" };

const PAGINAS = ["precios.html", "terminos.html"] as const;
const CASOS = [
  ["todo apagado", {}],
  ["solo el retiro", RETIRO],
  ["el retiro y la comisión, como hoy", COMISION],
  ["también la inscripción de un evento", EVENTO],
  ["también la inscripción con premios en dólares", CON_DOLARES],
] as const;
const casos = PAGINAS.flatMap((pagina) => CASOS.map(([nombre, env]) => ({ pagina, nombre, env: env as Record<string, string> })));

const leer = (f: string): string => readFileSync(resolve(f), "utf8");
const poner = (html: string): void => {
  document.body.replaceChildren(...new DOMParser().parseFromString(html, "text/html").body.childNodes);
};
/** Lo que se lee, elemento por elemento, con los espacios juntos (menos el que no se parte) y el enlace de cada uno. */
const dicho = (): string[] =>
  [...document.querySelectorAll("main h1, main h2, main h3, main p, main li, main a, main summary")].map(
    (el) => `${el.localName} ${el.getAttribute("href") ?? ""} ${(el.textContent ?? "").replace(/[ \t\r\n]+/g, " ").trim()}`,
  );
/** Lo que hace el navegador al abrir la página o al cambiar de idioma (`pagina.ts`). */
const pintar = (l: "es" | "en", env: Record<string, string>): void => {
  setLang(l);
  pintarElCostoDelRetiro(document, costoDelRetiroTexto(l, env));
  pintarLaComision(document, comisionTexto(l, env));
  pintarElEvento(document, eventoTexto(l, env), comisionTexto(l, env));
};

afterEach(() => {
  usarTextos(T);
  document.body.replaceChildren();
});

describe.each(casos)("$pagina con $nombre", ({ pagina, env }) => {
  const armada = paginaConNumeros(env, leer(pagina), T.es);
  const textos = { es: textosConSusNumeros(env, "es", T.es, armada.claves), en: textosConSusNumeros(env, "en", T.en, armada.claves) };

  it("antes de correr nada dice, letra por letra, lo que hoy arma el navegador en español", () => {
    poner(leer(pagina));
    pintar("es", env);
    const hoy = dicho();
    poner(armada.html);
    expect(dicho()).toEqual(hoy);
  });

  it("y en los dos idiomas sigue diciendo lo mismo, ida y vuelta", () => {
    for (const l of ["es", "en", "es"] as const) {
      poner(leer(pagina));
      usarTextos(T);
      pintar(l, env);
      const hoy = dicho();
      poner(armada.html);
      usarTextos(textos);
      pintar(l, env);
      expect(dicho(), l).toEqual(hoy);
      // Con solo el cambio de idioma ya están los números: no se ve un marcador mientras baja lo demás.
      setLang(l);
      expect(dicho(), `${l}, recién cambiado`).toEqual(hoy);
    }
  });

  it("no le queda ningún marcador a medio llenar, ni un molde de lo que lleva números", () => {
    expect(armada.html).not.toMatch(/\{[a-z]+\}/);
    expect(armada.html).not.toMatch(/<template data-con-(?:comision|retiro|evento)/);
    for (const clave of armada.claves.keys()) for (const l of ["es", "en"] as const) expect(String(textos[l][clave]), `${l} ${clave}`).not.toMatch(/\{[a-z]+\}/);
  });

  it("lo apagado no viaja, ni sus claves", () => {
    const con = (que: string): boolean => new RegExp(`\\sdata-${que}[\\s>=]`).test(armada.html);
    expect(con("retiro")).toBe("VITE_RETIRO_COSTO" in env);
    expect(con("comision")).toBe("VITE_COMISION_PB" in env);
    expect(con("evento")).toBe("VITE_EVENTO_AL_PAGAR" in env);
    expect(con("i-con-evento")).toBe("VITE_EVENTO_CON_DOLARES" in env);
    poner(armada.html);
    expect(cargaLaPlata(document)).toBe("VITE_RETIRO_COSTO" in env);
  });

  it("el molde de la compra, que tiene su propio camino, queda como está", () => {
    expect(armada.html).toContain("<template data-con-cobro>");
  });

  it("escribirlos dos veces no cambia nada", () => {
    expect(paginaConNumeros(env, armada.html, T.es).html).toBe(armada.html);
  });
});

describe("paginaConNumeros", () => {
  it("una página sin bloques sale igual, byte por byte", () => {
    const html = leer("juegos.html");
    expect(paginaConNumeros(COMISION, html, T.es)).toEqual({ html, claves: new Map() });
  });

  it("se lleva solo el comentario pegado al molde, y nada más de lo que hay antes", () => {
    const html = "<!-- uno --><p>Hola</p><!-- explica {c} -->\n<template data-con-retiro><p data-retiro>{c}</p></template><p>Chau</p>";
    expect(paginaConNumeros(RETIRO, html, {}).html).toBe("<!-- uno --><p>Hola</p><p data-retiro>0,70</p><p>Chau</p>");
    expect(paginaConNumeros({}, html, {}).html).toBe("<!-- uno --><p>Hola</p><p>Chau</p>");
  });

  it("un molde sin cerrar frena el armado", () => {
    expect(() => paginaConNumeros(RETIRO, "<template data-con-retiro><p>{c}</p>", {})).toThrow(/Falta cerrar un molde/);
  });
});
