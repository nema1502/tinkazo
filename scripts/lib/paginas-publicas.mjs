/**
 * Qué páginas del sitio son públicas, leído de las páginas mismas: un `.html` de la raíz del repositorio es público si no
 * lleva `noindex`. No hay una lista escrita a mano que se pueda olvidar: una página nueva entra sola, y las pruebas piden
 * lo que le falta (su dirección corta, su lugar en el mapa del sitio, su fecha).
 *
 * JavaScript sin dependencias, para Vitest y Node.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** El origen del sitio en producción. */
export const SITIO = "https://tinkazo.app";

/** Si una página pide no aparecer en los buscadores. */
export function conNoindex(html) {
  return /<meta name="robots" content="[^"]*\bnoindex\b/.test(html);
}

/** Los `.html` de la raíz que se pueden mostrar en un buscador, en orden alfabético (`["como-funciona.html", ...]`). */
export function paginasPublicas(raiz) {
  return readdirSync(raiz)
    .filter((f) => f.endsWith(".html"))
    .filter((f) => !conNoindex(readFileSync(join(raiz, f), "utf8")))
    .sort();
}

/** La dirección con que una página se declara: la portada en `/`, las demás con su `.html`. */
export function direccionDe(archivo) {
  return archivo === "index.html" ? `${SITIO}/` : `${SITIO}/${archivo}`;
}
