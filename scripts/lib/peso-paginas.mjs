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
  "como-funciona.html": 70779,
  "historia.html": 66786,
  "index.html": 639589,
  "juegos.html": 67417,
  "marca.html": 120562,
  "precios.html": 66698,
  "ruleta-de-nombres.html": 68080,
  "seguridad.html": 69736,
  "sorteo-en-clase.html": 67203,
  "sorteo-para-eventos.html": 68589,
  "sorteo-para-meetup.html": 76593,
  "sorteo-verificable.html": 68384,
  "terminos.html": 90754,
  "vivo.html": 26957,
};

/**
 * Lo mismo con la cara nueva entera (`VITE_SITIO_NUEVO`, `VITE_MUNDO` y `VITE_ANOTARSE_NUEVO` en 1), que es otro HTML con otras hojas. La
 * portada pesa más que la de siempre porque comparte página con la herramienta y lleva las dos hojas. Las de lectura pesan menos.
 */
export const MEDIDAS_CARA_NUEVA = {
  "como-funciona.html": 44055,
  "historia.html": 39661,
  "index.html": 669495,
  "juegos.html": 44989,
  "marca.html": 123582,
  "precios.html": 46760,
  "ruleta-de-nombres.html": 68860,
  "seguridad.html": 42924,
  "sorteo-en-clase.html": 67987,
  "sorteo-para-eventos.html": 69369,
  "sorteo-para-meetup.html": 77375,
  "sorteo-verificable.html": 69163,
  "terminos.html": 69420,
  "vivo.html": 26957,
};

/** No sale en un buscador, pero la abre cada persona que sigue un sorteo, con los datos de su celular. */
export const DEL_CELULAR = ["vivo.html"];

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

/** El peso de cada página pública de `dist/`, y el de la que abre quien sigue un sorteo. */
export function medirPaginas(dist) {
  if (!existsSync(join(dist, "index.html"))) throw new Error(`No hay un sitio armado en ${dist}. Armalo primero (pnpm build).`);
  const paginas = [...paginasPublicas(dist), ...DEL_CELULAR.filter((p) => existsSync(join(dist, p)))];
  return Object.fromEntries(paginas.map((p) => [p, pesoDe(dist, p)]));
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
