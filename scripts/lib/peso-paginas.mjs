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

/** Lo que pesaba cada página, en bytes comprimidos, el 22 de diciembre de 2026. La portada, el 23: lleva la herramienta, que elige entre el emblema y la persona. Los términos, el 23: dicen qué se guarda de un enlace con nombre. */
export const MEDIDAS = {
  "como-funciona.html": 70780,
  "historia.html": 66787,
  "index.html": 685625,
  "juegos.html": 67536,
  "marca.html": 120562,
  "precios.html": 66698,
  "ruleta-de-nombres.html": 68080,
  "seguridad.html": 69736,
  "sorteo-en-clase.html": 67203,
  "sorteo-para-eventos.html": 68589,
  "sorteo-para-meetup.html": 76593,
  "sorteo-verificable.html": 68384,
  "terminos.html": 93968,
  "vivo.html": 29479,
};

/**
 * Lo mismo con la cara nueva entera (`VITE_SITIO_NUEVO`, `VITE_MUNDO` y `VITE_ANOTARSE_NUEVO` en 1), que es otro HTML con otras hojas. La
 * portada pesa más que la de siempre porque comparte página con la herramienta y lleva las dos hojas y los textos de las dos. Las de
 * lectura pesan hasta un 40 % menos: por eso tienen su propia medida, que si no podrían engordar 25 KB sin que nadie se entere. Medidas
 * el 23 de diciembre de 2026. Historia, juegos, precios y términos, el 24: la cabecera de todas lleva Soy una empresa con su dibujo, que
 * se ve apenas abre la página y por eso no puede bajar después.
 */
export const MEDIDAS_CARA_NUEVA = {
  "como-funciona.html": 45626,
  "historia.html": 42582,
  "index.html": 698596,
  "juegos.html": 43896,
  "marca.html": 97955,
  "precios.html": 42359,
  "ruleta-de-nombres.html": 46346,
  "seguridad.html": 44500,
  "sorteo-en-clase.html": 45267,
  "sorteo-para-eventos.html": 46374,
  "sorteo-para-meetup.html": 54565,
  "sorteo-verificable.html": 46793,
  "terminos.html": 72339,
  "vivo.html": 29594,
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
