import { type TextoDeLaComision, comisionTexto, conLaComision } from "./comision-texto";
import { pintarElCostoDelEnvio } from "./costo-del-envio";
import { pintarElCostoDelRetiro } from "./costo-del-retiro";
import { type TextoDelEvento, conElEvento, eventoTexto } from "./evento-texto";
import { getLang, textos } from "./idioma";
import { ponerHtml } from "./textos-html";

/**
 * Lo que pone en una página de lectura los números de lo que se cobra. Lo baja `pagina.ts` con `import()`, solo en las páginas que
 * traen alguno de esos bloques (`plata-en-la-pagina.ts`). Lo que escribe cada número vive aparte (`comision-texto.ts` y
 * `evento-texto.ts`): la portada usa eso y no baja nada de acá.
 */

/**
 * Los números de los bloques con plata de la página, en su idioma: el retiro, el envío de un premio, que va en los mismos moldes con
 * su propio costo, la comisión de una campaña y la inscripción de un evento, que va última porque escribe encima de la comisión. Sin
 * nada configurado, la página queda como estaba.
 */
export function pintarLaPlata(doc: Document): void {
  pintarElCostoDelRetiro(doc);
  pintarElCostoDelEnvio(doc);
  pintarLaComision(doc);
  pintarElEvento(doc);
}

/**
 * Pone en la página lo que dice la comisión. Cada `<template data-con-comision>` se cambia por lo que tiene adentro; en cada
 * texto (`data-i`) de un bloque marcado con `data-comision` va el del diccionario con sus marcadores cambiados; y un elemento
 * con `data-i-con-comision` pasa a usar esa otra clave (la respuesta de la página cambia cuando hay comisión). Sin comisión
 * (`null`) no hace nada y la página queda como si no existiera.
 *
 * Hay que volver a llamarla después de cada cambio de idioma: `setLang` escribe de nuevo el texto del diccionario, con sus
 * marcadores.
 */
export function pintarLaComision(raiz: ParentNode, c: TextoDeLaComision | null = comisionTexto()): void {
  if (c === null) return;
  for (const molde of raiz.querySelectorAll<HTMLTemplateElement>("template[data-con-comision]")) {
    molde.replaceWith(molde.content.cloneNode(true));
  }
  const dict = textos(getLang());
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-i-con-comision]")) {
    const clave = el.dataset.iConComision ?? "";
    if (typeof dict[clave] === "string") el.dataset.i = clave;
  }
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-comision] [data-i], [data-comision][data-i], [data-i-con-comision]")) {
    const v = dict[el.dataset.i ?? ""];
    const base = typeof v === "string" ? v : (el.textContent ?? "");
    el.textContent = conLaComision(base, c);
  }
}

/**
 * Pone en la página lo que dice la inscripción. Cada `<template data-con-evento>` se cambia por lo que tiene adentro; en cada texto
 * (`data-i`) de un bloque marcado con `data-evento` va el del diccionario con sus marcadores cambiados; y un elemento con
 * `data-i-con-evento` pasa a usar esa otra clave solo si hay ejemplo de la campaña con dólares (la tarjeta de la campaña de
 * empresa, que lleva también los números de la comisión). Sin el cobro (`null`) no hace nada.
 *
 * Va después de `pintarLaComision` y hay que volver a llamarla después de cada cambio de idioma.
 */
export function pintarElEvento(raiz: ParentNode, e: TextoDelEvento | null = eventoTexto(), c: TextoDeLaComision | null = comisionTexto()): void {
  if (e === null) return;
  for (const molde of raiz.querySelectorAll<HTMLTemplateElement>("template[data-con-evento]")) {
    molde.replaceWith(molde.content.cloneNode(true));
  }
  const dict = textos(getLang());
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-evento] [data-i], [data-evento][data-i]")) {
    const v = dict[el.dataset.i ?? ""];
    el.textContent = conElEvento(typeof v === "string" ? v : (el.textContent ?? ""), e);
  }
  // Un texto con enlace (`data-i-html`, como el correo de Términos) no lo pinta el cambio de idioma mientras está en el molde: se
  // pinta acá, con el diccionario del idioma de la página.
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-evento] [data-i-html], [data-evento][data-i-html]")) {
    const v = dict[el.dataset.iHtml ?? ""];
    if (typeof v === "string") ponerHtml(el, conElEvento(v, e));
  }
  if (e.x === null) return;
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-i-con-evento]")) {
    const clave = el.dataset.iConEvento ?? "";
    const v = dict[clave];
    if (typeof v !== "string") continue;
    el.dataset.i = clave;
    el.textContent = conElEvento(c === null ? v : conLaComision(v, c), e);
  }
}
