/**
 * Todas las direcciones con que alguien puede llegar al sitio, para comprobar que ninguna se quede dando vueltas (#854). Salen de los
 * archivos y de `vercel.json`: una página nueva, una entrada del blog o una regla entran solas, sin sumarlas acá.
 *
 * Las usan `src/direcciones-sin-vueltas.test.ts`, que las sigue sin navegador, y `scripts/check-vueltas.mjs`, que las abre en Chrome.
 *
 * JavaScript sin dependencias, para Vitest y Node.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PUERTAS as PALABRAS } from "../../src/nombre/puertas.ts";

const deLaCarpeta = (carpeta) =>
  readdirSync(carpeta)
    .filter((f) => f.endsWith(".html"))
    .map((f) => f.slice(0, -".html".length))
    .sort();

/** El nombre de una guía en inglés: el `ruta` de sus datos, adentro de `en`, o el de su archivo si no dice otro (`docs/blog.md`). */
function nombreEnIngles(raiz, nombre) {
  const guia = readFileSync(join(raiz, "blog", `${nombre}.html`), "utf8");
  return JSON.parse(guia.slice(guia.indexOf(">") + 1, guia.indexOf("</script>"))).en.ruta ?? nombre;
}

/** Las páginas del blog, sin la extensión: cada guía en español y, con su nombre en inglés, en inglés. */
export const paginasDelBlog = (raiz) => deLaCarpeta(join(raiz, "blog")).flatMap((p) => [`blog/${p}`, `en/blog/${nombreEnIngles(raiz, p)}`]);

/** Los archivos `.html` que se publican, sin la extensión: las páginas de la raíz, las sueltas de `public/` y el blog en los dos idiomas. */
export function paginasDelSitio(raiz) {
  return {
    sueltas: [...new Set([...deLaCarpeta(raiz), ...deLaCarpeta(join(raiz, "public"))])].sort(),
    blog: paginasDelBlog(raiz),
  };
}

/** Las direcciones de siempre de cada idioma, las palabras que la gente prueba (`src/nombre/puertas.ts`) y las que no son de ninguna página: ahí también se llega. */
const PUERTAS = ["/", ...[...PALABRAS.keys()].flatMap((p) => [`/${p}`, `/${p}/`]), "/una-que-no-existe", "/una-que-no-existe/", "/no/existe", "/en/no-existe", "/no-existe.html"];

/**
 * Las maneras de escribir una página: con y sin barra, con el punto que le queda de una frase, en mayúsculas y pidiendo el inglés. Del
 * blog, las suyas: `/blog/luma`, con barra, y con `.html`.
 */
function formasDe(pagina) {
  const limpia = pagina.endsWith("blog/index") ? pagina.slice(0, -"/index".length) : pagina;
  const formas = [`/${limpia}`, `/${limpia}/`, `/${limpia}.`, `/${limpia.toUpperCase()}`, `/${pagina}.html`];
  return [...formas, ...formas.map((f) => `${f}?lang=en`)];
}

/** Las redirecciones y las reescrituras de un solo archivo (`/og.jpg`). Las que llevan partes con nombre ya las cubren las páginas. */
const delServidor = (vercel) => (vercel.redirects ?? []).map((r) => r.source).filter((s) => /^[\w/.-]+$/.test(s));

/** Los enlaces con código (`/c/:id`, `/v/:id`), con y sin su clave, y el de antes de una noche. Con uno que no existe: también es un camino. */
function conCodigo(vercel) {
  const reglas = (vercel.rewrites ?? []).map((r) => /^(\/[a-z]\/):id$/.exec(r.source)?.[1]).filter(Boolean);
  const clave = "A".repeat(22);
  return [...reglas.flatMap((r) => [`${r}Ab3dE6gH`, `${r}Ab3dE6gH#${clave}`]), `/#juntos=Ab3dE6gH.${clave}`];
}

/** Todas, sin repetir. */
export function direccionesDelSitio(raiz, vercel) {
  const { sueltas, blog } = paginasDelSitio(raiz);
  const puertas = PUERTAS.flatMap((p) => [p, `${p}?lang=en`]);
  return [...new Set([...puertas, ...[...sueltas, ...blog].flatMap(formasDe), ...conCodigo(vercel), ...delServidor(vercel)])];
}

/** Las que alcanzan para mirar el sitio publicado sin cargarlo: las puertas y cada página una sola vez. */
export function direccionesParaElPublicado(raiz) {
  const { sueltas, blog } = paginasDelSitio(raiz);
  const sinExtension = (p) => `/${p.replace(/\/index$/, "")}`;
  // La portada ya está en las puertas.
  return ["/", "/en", "/en/", "/es/", "/pt", "/una-que-no-existe", "/PRECIOS/", ...sueltas.filter((p) => p !== "index" && p !== "404").map((p) => `/${p}.html`), ...blog.map(sinExtension)];
}
