/**
 * Lo que baja al abrirse cada página pública (la portada y las de lectura), comprimido como lo recibe el navegador: su HTML,
 * el código que pide de entrada y sus hojas de estilo. La página del celular de quien participa tiene su propia medida, más
 * estricta (`peso-participar.mjs`).
 *
 * El tope de cada una es lo que pesaba el día en que se anotó más un 3 %. No es una meta: es para que una página no engorde sin
 * que nadie se entere. Lo que se baja después con `import()`, las imágenes y los videos no cuentan, salvo la herramienta: la portada la
 * baja aparte y es casi todo el peso, así que tiene su propia medida (`pesoDeLaHerramienta`).
 *
 * Si un cambio pasa su tope, primero se mira si lo que suma puede bajar después. Si de verdad tiene que ir de entrada, se anota
 * acá la medida nueva, con la razón en el commit. Si una página adelgaza, conviene bajar su número.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { paginasPublicas } from "./paginas-publicas.mjs";
import { comprimido, hojasDelHtml, loQueBajaCon, trozosDelHtml, trozosQueTraen } from "./peso-participar.mjs";

/** Cuánto puede crecer cada página sobre lo anotado. */
export const MARGEN = 0.03;

/** Lo que pesaba cada página, en bytes comprimidos, el 22 de diciembre de 2026. La portada, el 29: la herramienta baja al pedirla, con su propia medida más abajo, los textos viajan por idioma y el guion que cuida la carga lleva la lista de lo que baja aparte. Los términos, el 23: dicen qué se guarda de un enlace con nombre. */
export const MEDIDAS = {
  "como-funciona.html": 70780,
  "historia.html": 66787,
  "index.html": 98747,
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
 * portada, medida el 29, lleva las hojas de la cara nueva pero ya no arranca la herramienta de entrada. Las de
 * lectura pesan hasta un 40 % menos: por eso tienen su propia medida, que si no podrían engordar 25 KB sin que nadie se entere. Medidas
 * el 23 de diciembre de 2026. Precios, términos y sorteo verificable, el 29: el código común quedó en más archivos, que la portada baja sin la herramienta, y el
 * guion que cuida la carga suma lo que baja aparte. Juegos, el 24: al final lleva el botón de tres guías del blog, en los dos idiomas.
 */
export const MEDIDAS_CARA_NUEVA = {
  "como-funciona.html": 45626,
  "historia.html": 41237,
  "index.html": 112165,
  "juegos.html": 44010,
  "marca.html": 97955,
  "precios.html": 42538,
  "ruleta-de-nombres.html": 46346,
  "seguridad.html": 44500,
  "sorteo-en-clase.html": 45267,
  "sorteo-para-eventos.html": 46374,
  "sorteo-para-meetup.html": 54565,
  "sorteo-verificable.html": 48191,
  "terminos.html": 72516,
  "vivo.html": 29594,
};

/** El módulo de la herramienta, que la portada baja con `import()` (`src/entrada-portada.ts`). */
export const MODULO_DE_LA_HERRAMIENTA = "src/main.ts";

/** Lo que suma la herramienta a lo que la portada ya pidió, con sus hojas principales, el 29 de diciembre de 2026. Lo paga quien entra directo, quien tiene su cuenta guardada y quien toca Entrar. */
export const MEDIDA_DE_LA_HERRAMIENTA = 615648;
/** Lo mismo con la cara nueva entera. */
export const MEDIDA_DE_LA_HERRAMIENTA_CARA_NUEVA = 619778;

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

/**
 * Lo que baja al pedir la herramienta: su trozo, todo lo que trae con él y sus hojas, sin lo que la portada ya pidió. Las principales
 * (`src/herramienta-estilos.ts`) las pide ella al arrancar, con otro `import()`, y se suman por su nombre. Falla si no encuentra el trozo,
 * la lista o esa hoja: sin eso, volvería a crecer sin que nadie se entere.
 */
export function pesoDeLaHerramienta(dist) {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const leer = (ruta) => readFileSync(join(dist, ruta.replace(/^\//u, "")));
  const { js } = trozosDelHtml(html);
  const trozos = trozosQueTraen(dist, MODULO_DE_LA_HERRAMIENTA);
  if (trozos.length !== 1) throw new Error(`${MODULO_DE_LA_HERRAMIENTA} tiene que estar en un solo trozo y está en ${trozos.length}: sin él no se puede medir la herramienta.`);
  if (js.includes(trozos[0])) throw new Error(`index.html baja ${trozos[0]} al abrir: la herramienta tiene que bajar aparte, con import().`);
  const lista = js.map((ruta) => loQueBajaCon(leer(ruta).toString("utf8"), trozos[0])).find((l) => l !== null);
  if (!lista) throw new Error(`No se pudo leer qué baja con ${trozos[0]}: el armado cambió la forma de escribirlo.`);
  const principales = readdirSync(join(dist, "assets")).filter((f) => /^herramienta-estilos-[\w-]+\.css$/.test(f));
  if (principales.length !== 1) throw new Error(`Las hojas de la herramienta (src/herramienta-estilos.ts) tienen que salir en un archivo, y salieron en ${principales.length}.`);
  const ya = new Set([...js, ...hojasDelHtml(html)]);
  const peso = { js: 0, css: 0, total: 0 };
  for (const ruta of new Set([trozos[0], ...lista, `/assets/${principales[0]}`])) {
    if (ya.has(ruta)) continue;
    const bytes = comprimido(leer(ruta));
    peso[ruta.endsWith(".css") ? "css" : "js"] += bytes;
    peso.total += bytes;
  }
  return peso;
}

/** Si la herramienta pasa su tope, en una frase. */
export function problemasDeLaHerramienta({ total }, medida = MEDIDA_DE_LA_HERRAMIENTA) {
  const tope = Math.floor(medida * (1 + MARGEN));
  return total <= tope ? [] : [`La herramienta (${MODULO_DE_LA_HERRAMIENTA}) pesa ${enKb(total)} y su tope es ${enKb(tope)} (${total} bytes contra ${tope}). Mirá si lo que suma puede bajar después, con import().`];
}

/** Y su renglón del informe. */
export const informeDeLaHerramienta = (p, medida = MEDIDA_DE_LA_HERRAMIENTA) =>
  `${"la herramienta, aparte".padEnd(28)} ${enKb(p.total).padStart(9)} de ${enKb(Math.floor(medida * (1 + MARGEN))).padStart(9)}   código ${enKb(p.js)}, estilos ${enKb(p.css)}   (${p.total})`;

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
