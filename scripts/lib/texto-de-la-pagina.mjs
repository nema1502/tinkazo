/**
 * Lo que dice una página, leído como lo lee un buscador: sin correr JavaScript y sin nada de lo que no es lectura.
 *
 * Lo usan la fecha del mapa del sitio (`fechas-del-mapa.mjs`), que cambia cuando cambia este texto, y la comprobación del
 * sitio armado (`lo-armado.mjs`), que le pide un piso de palabras a cada página.
 *
 * Qué cuenta como lectura: lo de `<main>`, menos los guiones, los estilos, los dibujos, el menú, lo escondido y la
 * herramienta de sortear, que en la portada viaja en la misma página (`.app-only`). El menú y el pie son iguales en todas:
 * si contaran, sumar un enlace le cambiaría la fecha al sitio entero.
 *
 * JavaScript para Node y Vitest. Lee el HTML con jsdom, no con expresiones regulares.
 */
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";

/** Un documento de un HTML, sin correr nada de lo que trae. */
export function documentoDe(html) {
  return new JSDOM(html).window.document;
}

const NO_ES_LECTURA = "script, style, svg, nav, header, footer, noscript, .app-only, [hidden]";

/**
 * Recorre lo que se lee de una página, en orden. `conMoldes` entra también a los `<template>`: lo que la página dice cuando
 * algo está prendido.
 */
function recorrer(raiz, conMoldes, alTexto, alElemento) {
  for (const nodo of raiz.childNodes) {
    if (nodo.nodeType === 3) alTexto(nodo.data);
    else if (nodo.nodeType === 1) {
      if (nodo.matches(NO_ES_LECTURA)) continue;
      if (nodo.localName === "template") {
        if (conMoldes) recorrer(nodo.content, conMoldes, alTexto, alElemento);
        continue;
      }
      alElemento(nodo);
      recorrer(nodo, conMoldes, alTexto, alElemento);
    }
  }
}

const enUnaLinea = (s) => s.replace(/\s+/g, " ").trim();

/** El texto de lectura de una página ya leída (`documentoDe`), en una línea. */
export function textoDeLectura(documento, { conMoldes = false } = {}) {
  const partes = [];
  const main = documento.querySelector("main");
  if (main) recorrer(main, conMoldes, (t) => partes.push(t), () => {});
  return enUnaLinea(partes.join(" "));
}

/** Cuántas palabras tiene un texto. */
export function palabrasDe(texto) {
  return texto.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
}

/** Los atributos que nombran un texto de lectura del diccionario. */
const CLAVES = ["data-i", "data-i-html", "data-i-alt", "data-i-con-comision", "data-i-con-evento"];

/**
 * La huella de lo que una página dice en los dos idiomas. El español sale del HTML y el inglés, que la página pinta con el
 * diccionario, de los textos de las mismas claves. Entran el título, la descripción y el texto de las imágenes.
 */
export function huellaDeLaPagina(html, diccionario) {
  const documento = documentoDe(html);
  const partes = [documento.title, documento.querySelector('meta[name="description"]')?.getAttribute("content") ?? ""];
  const claves = [documento.documentElement.getAttribute("data-titulo-clave"), documento.documentElement.getAttribute("data-desc-clave")];
  const main = documento.querySelector("main");
  const texto = [];
  if (main) {
    recorrer(main, true, (t) => texto.push(t), (el) => {
      for (const a of CLAVES) claves.push(el.getAttribute(a));
      if (el.getAttribute("alt")) partes.push(el.getAttribute("alt"));
    });
  }
  partes.push(texto.join(" "));
  // El español de una clave que no está escrita en el HTML (la que entra con algo prendido) también cuenta.
  for (const clave of new Set(claves.filter(Boolean))) partes.push(String(diccionario.es[clave] ?? ""), String(diccionario.en[clave] ?? ""));
  return createHash("sha256").update(partes.map(enUnaLinea).join("\n")).digest("hex").slice(0, 16);
}
