/**
 * Si una página de lectura tiene que cargar lo de la inscripción en tu evento (`evento-texto.ts`). Va aparte y chico a propósito:
 * lo importa `pagina.ts`, que importan casi todas las páginas, incluida la del celular de quien se anota (`participar.ts`), que no
 * puede cargar nada del cobro del evento (`campana/evento-paridad.test.ts`). Por eso `evento-texto.ts` se baja con `import()`
 * solo donde hace falta, como lo de la compra (`cobro-en-la-pagina.ts`).
 *
 * - Con un `<template data-con-evento>` en la página (precios y términos), o con su bloque ya en el HTML (`data-evento`, o un
 *   texto con `data-i-con-evento`): sí.
 * - Si no, no se baja nada: es lo de siempre.
 */
export function cargaElEvento(doc: Pick<Document, "querySelector">): boolean {
  return doc.querySelector("template[data-con-evento], [data-evento], [data-i-con-evento]") !== null;
}
