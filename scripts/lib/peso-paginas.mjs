/**
 * Lo que baja al abrirse cada página pública (la portada y las de lectura), comprimido como lo recibe el navegador: su HTML,
 * el código que pide de entrada y sus hojas de estilo. La página del celular de quien participa tiene su propia medida, más
 * estricta (`peso-participar.mjs`).
 *
 * El tope de cada una es lo que pesaba el día en que se anotó más un 3 %. No es una meta: es para que una página no engorde sin
 * que nadie se entere. Lo que se baja después con `import()`, las imágenes y los videos no cuentan.
 *
 * Si un cambio pasa su tope, primero se mira si lo que suma puede bajar después. Si de verdad tiene que ir de entrada, se anota
 * acá la medida nueva, con la razón en el commit. Si una página adelgaza, conviene bajar su número.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { paginasPublicas } from "./paginas-publicas.mjs";
import { comprimido, hojasDelHtml, trozosDelHtml } from "./peso-participar.mjs";

/** Cuánto puede crecer cada página sobre lo anotado. */
export const MARGEN = 0.03;

/** Lo que pesaba cada página, en bytes comprimidos, el 22 de diciembre de 2026. */
export const MEDIDAS = {
  "como-funciona.html": 68579,
  "historia.html": 64529,
  "index.html": 639589,
  "juegos.html": 65188,
  "marca.html": 120562,
  "precios.html": 64433,
  "ruleta-de-nombres.html": 65842,
  "seguridad.html": 67496,
  "sorteo-en-clase.html": 64979,
  "sorteo-para-eventos.html": 66357,
  "sorteo-para-meetup.html": 73719,
  "sorteo-verificable.html": 66128,
  "terminos.html": 90754,
};

/**
 * Lo mismo con la cara nueva entera (`VITE_SITIO_NUEVO`, `VITE_MUNDO` y `VITE_ANOTARSE_NUEVO` en 1), que es otro HTML con otras hojas. La
 * portada pesa más que la de siempre porque comparte página con la herramienta y lleva las dos hojas y los textos de las dos. Las de
 * lectura pesan hasta un 40 % menos: por eso tienen su propia medida, que si no podrían engordar 25 KB sin que nadie se entere. Las que
 * llegan de un buscador (`sorteo-*` y `ruleta-de-nombres`) siguen con la hoja de siempre y suman el código de la cara nueva.
 */
export const MEDIDAS_CARA_NUEVA = {
  "como-funciona.html": 44264,
  "historia.html": 39872,
  "index.html": 665660,
  "juegos.html": 41640,
  "marca.html": 123582,
  "precios.html": 41237,
  "ruleta-de-nombres.html": 68860,
  "seguridad.html": 43134,
  "sorteo-en-clase.html": 67987,
  "sorteo-para-eventos.html": 69369,
  "sorteo-para-meetup.html": 77375,
  "sorteo-verificable.html": 69163,
  "terminos.html": 65960,
};

/** El tope de una página en bytes, o `null` si todavía no tiene medida anotada. */
export function topeDe(pagina, medidas = MEDIDAS) {
  return pagina in medidas ? Math.floor(medidas[pagina] * (1 + MARGEN)) : null;
}

/** Lo que baja una página de `dist/` al abrirse: `{ html, js, css, total }`, en bytes comprimidos. */
export function pesoDe(dist, pagina) {
  const html = readFileSync(join(dist, pagina));
  const texto = html.toString("utf8");
  const sumar = (rutas) =>
    rutas.reduce((suma, ruta) => {
      const local = join(dist, ruta.replace(/^\//u, ""));
      if (!existsSync(local)) throw new Error(`${pagina} pide ${ruta} y no está en ${dist}.`);
      return suma + comprimido(readFileSync(local));
    }, 0);
  const js = sumar(trozosDelHtml(texto).js);
  const css = sumar(hojasDelHtml(texto));
  return { html: comprimido(html), js, css, total: comprimido(html) + js + css };
}

/** El peso de cada página pública de `dist/`. */
export function medirPaginas(dist) {
  if (!existsSync(join(dist, "index.html"))) throw new Error(`No hay un sitio armado en ${dist}. Armalo primero (pnpm build).`);
  return Object.fromEntries(paginasPublicas(dist).map((p) => [p, pesoDe(dist, p)]));
}

const enKb = (bytes) => `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;

/** Qué páginas pasan su tope o no lo tienen, en frases. */
export function problemasDePeso(pesos, medidas = MEDIDAS) {
  return Object.entries(pesos).flatMap(([pagina, { total }]) => {
    const tope = topeDe(pagina, medidas);
    if (tope === null) return [`${pagina} no tiene tope: anotá su medida (${total}) en MEDIDAS, en scripts/lib/peso-paginas.mjs.`];
    if (total <= tope) return [];
    return [`${pagina} pesa ${enKb(total)} y su tope es ${enKb(tope)} (${total} bytes contra ${tope}). Mirá si lo que suma puede bajar después, con import().`];
  });
}

/** El informe en renglones, listo para imprimir. */
export function informeDePeso(pesos, medidas = MEDIDAS) {
  return Object.entries(pesos)
    .map(([pagina, p]) => `${pagina.padEnd(28)} ${enKb(p.total).padStart(9)} de ${enKb(topeDe(pagina, medidas) ?? 0).padStart(9)}   HTML ${enKb(p.html)}, código ${enKb(p.js)}, estilos ${enKb(p.css)}   (${p.total})`)
    .join("\n");
}
