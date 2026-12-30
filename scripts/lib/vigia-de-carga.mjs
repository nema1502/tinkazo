/**
 * El vigía de la carga tal como va en línea en cada página: el guion de `src/vigia-de-carga.js` sin los comentarios ni la
 * sangría. Lo usan el armado, que lo pone en las páginas (`vigiaDeCarga` en `vite.config.ts`), y las pruebas, que lo corren y
 * exigen que la política de `vercel.json` traiga el hash de este mismo texto.
 *
 * Los renglones terminan siempre en LF: en una copia de Windows el archivo puede tener otros finales, y el hash cambiaría.
 *
 * JavaScript con el minificador de Vite, para `vite.config.ts` (con los tipos de `vigia-de-carga.d.mts`), Vitest y Node.
 */
import { minifySync } from "vite";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PAGINAS_QUE_SE_ADELANTAN } from "./adelantar-lectura.mjs";

const FUENTE = resolve(dirname(fileURLToPath(import.meta.url)), "../../src/vigia-de-carga.js");

/** Las páginas que no lo llevan: la del celular de quien participa tiene un tope de peso y no entra. */
export const PAGINAS_SIN_VIGIA = ["participar"];

/** Las que se leen igual aunque falte su JavaScript: ahí el aviso va abajo, sin tapar lo que se lee. */
export const PAGINAS_DE_LECTURA = [...PAGINAS_QUE_SE_ADELANTAN, "marca"];

/** El texto exacto del guion: la política lleva su hash. */
export function textoDelVigia() {
  // Acortar nombres y espacios sin transformar la lógica que debe correr en navegadores viejos.
  const fuente = readFileSync(FUENTE, "utf8").replace(/\r\n/g, "\n");
  return minifySync("vigia.js", fuente, { compress: false }).code;
}

/**
 * La página armada con el vigía antes de su primer archivo. Tiene que correr antes: un guion que va después de una hoja de
 * estilos espera a que esa hoja llegue, y si no llega no corre nunca.
 *
 * Lo demás queda como estaba. Subir las hojas al principio de la cabeza adelanta el primer pintado de la portada unos 100 ms
 * con 3G, pero atrasa medio segundo el arranque de la herramienta: se probó y no se hizo.
 *
 * `herramienta` son los archivos de `/assets/` que la portada baja aparte, por su nombre. Van en la etiqueta y no en el guion, que tiene
 * que ser el mismo en cada armado: la política lleva su hash.
 * `despues` son los que ella pide recién al arrancar.
 */
export function conVigia(html, pagina, herramienta = [], despues = []) {
  const nombre = pagina.replace(/^.*\//, "").replace(/\.html$/, "");
  if (PAGINAS_SIN_VIGIA.includes(nombre)) return html;
  const primero = html.search(/<(?:script\b[^>]*\btype="module"|link\b[^>]*\brel="(?:stylesheet|modulepreload)")/);
  if (primero < 0) return html;
  const marca = PAGINAS_DE_LECTURA.includes(nombre) ? " data-lectura" : "";
  const lista = (cual, nombres) => (nombres.length ? ` data-${cual}="${nombres.join(" ")}"` : "");
  const aparte = lista("herramienta", herramienta) + lista("despues", despues);
  return `${html.slice(0, primero)}<script${marca}${aparte}>${textoDelVigia()}</script>\n  ${html.slice(primero)}`;
}
