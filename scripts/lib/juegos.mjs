import { readFileSync } from "node:fs";

/**
 * Qué juegos mira cada auditor cuando se le pide "todos".
 *
 * Una sola lista, para que el selector y los auditores no se desacomoden: el
 * 21 de octubre de 2026 el selector quedó en diez y cinco auditores seguían
 * midiendo trece, con tres que nadie puede elegir.
 */

/**
 * Los ocho del selector, en el orden de `docs/juegos.md`: son los que se pueden elegir (el Guajojó y El Toborochi entraron
 * el 2 de noviembre de 2026, y Bolillas a fines de diciembre de 2026). De pie y El Trueque salieron el 26 de octubre de 2026,
 * y la chovena, el teleférico y La Entrada el 8 de diciembre de 2026 (issue 333: no se entendieron en la pantalla grande,
 * o la sala ve comparsas y no personas): quedan en observación y siguen abriendo con `?demo=`.
 */
export const SELECTOR = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];

/** Las ediciones de un juego (`src/games/ediciones.ts`): no están en el selector y se abren con su enlace. Le piden a un celular lo mismo que su juego. */
export const EDICIONES = ["salar"];

/**
 * Los que salieron del selector y siguen abriendo con `?demo=`. No entran en un
 * `todos`: se piden por nombre (`audit-rigor.mjs tombola`) o con
 * `pnpm audit:todo --todos-los-juegos`.
 */
export const FUERA_DEL_SELECTOR = ["tombola", "pasanaku", "stellar", "luz", "ledger", "rockets", "totora", "quien", "trueque", "chovena", "teleferico", "oruro"];

/**
 * Un botón del selector está «apagado» cuando está pero no se ve: el propio botón (no el paso que lo contiene) con el
 * atributo `hidden`, `display: none` o `visibility: hidden`. Es una función para correr en la página (se pega en el
 * texto que se evalúa) y la usan igual `audit-game` (comprobación 7: dice «apagado») y `audit-ui` (qué botones cuentan
 * para las miniaturas): así los dos auditores no se desacuerdan sobre qué es un juego apagado.
 */
export const BOTON_APAGADO_JS = "((b) => b.hidden || getComputedStyle(b).display === 'none' || getComputedStyle(b).visibility === 'hidden')";

/**
 * El detalle de la comprobación 7 de `audit-game` ("el juego tiene su botón en
 * el selector"). El resultado de la comprobación depende solo de que el botón
 * exista; esto solo cambia lo que cuenta. Un botón que está pero oculto (el
 * atributo `hidden`, `display: none` o `visibility: hidden` en el propio botón)
 * es un juego apagado: se puede abrir con `?demo=` y nadie lo puede elegir, y
 * el detalle lo dice. Un botón que falta es otra cosa y sigue diciendo cuál.
 */
export function detalleDelBoton(opcion, juego) {
  if (!opcion) return `falta #g-${juego}`;
  const nombre = `"${String(opcion.text ?? "").trim()}"`;
  return opcion.apagado ? `${nombre} · apagado: el botón está oculto en el selector` : nombre;
}

/**
 * Lo que `audit-game` le pide a una edición (`src/games/ediciones.ts`) en lugar del botón: no está en el selector a propósito, y se abre con su enlace.
 * `opcion`: su botón, si alguien se lo puso. `actual`: el juego que la página dice que se jugó, en cada idioma. `cartas` y `diccionario`: los textos de
 * `src/ui/gamecard.ts` y de `src/i18n.ts`, de donde sale su nombre. Una dirección que no conoce la edición cae en la carrera, y acá se nota.
 */
export function comprobarEdicion(juego, { opcion, actual, cartas, diccionario }) {
  const clave = [...cartas.matchAll(/\b([a-z]{3,12}): "(jg[A-Za-z]+)"/g)].find((m) => m[1] === juego)?.[2] ?? "";
  const nombres = [...diccionario.matchAll(/\b(jg[A-Za-z]+): "([^"]+)"/g)].filter((m) => m[1] === clave).map((m) => m[2]);
  return {
    abre: { ok: !opcion && !!nombres[0] && actual.es === nombres[0], detalle: opcion ? `tiene un botón en el selector: #${opcion.id}` : `se jugó "${actual.es}"` },
    nombre: { ok: nombres.length === 2 && actual.en === nombres[1], detalle: clave ? `${clave} aparece ${nombres.length} vez/veces y en inglés se lee "${actual.en}"` : "sin nombre en gamecard.ts" },
  };
}

/**
 * Los juegos del kit (`src/games/pixi/kit/catalogo.ts`), en el orden del catálogo.
 * Los lee del archivo, así que un juego que nace con `nuevo-juego.mjs` entra a
 * los auditores sin tocar esta lista. Todos tienen el golpe del director de
 * cámara (`kit/director.ts`): el pico de su zoom se mide dentro del golpe.
 */
export function juegosDelKit(raiz = new URL("../..", import.meta.url)) {
  const ruta = new URL("src/games/pixi/kit/catalogo.ts", raiz);
  const texto = readFileSync(ruta, "utf8");
  return [...texto.matchAll(/^\s*id:\s*"([a-z]{3,12})",/gm)].map((m) => m[1]);
}

/**
 * Los que hoy se pueden abrir y se auditan por completo: los ocho del selector y los cinco que salieron (la chovena,
 * el teleférico y La Entrada el 8 de diciembre de 2026, De pie y El Trueque el 26 de octubre, que siguen con su juego, su
 * letra y su golpe de cámara). Un `todos` mira los ocho; `doce` mira estos (hasta el 2 de noviembre de 2026 eran ocho más
 * dos y se pedían con «diez»; hasta el 8 de diciembre, diez del selector más dos). Desde fines de diciembre de 2026, con
 * Bolillas, son trece: el pedido se sigue llamando "doce", porque así lo conocen los auditores y la batería.
 */
export const LOS_DOCE = [...SELECTOR, "chovena", "teleferico", "oruro", "quien", "trueque"];

/**
 * Los juegos de un pedido: "todos" son los del selector; "doce", los del selector más los cinco que salieron (la chovena,
 * el teleférico, La Entrada, De pie y El Trueque), para que ningún juego que todavía abre se quede sin auditar; una lista con comas, esos.
 */
export function juegosDe(cual) {
  if (!cual || cual === "todos") return [...SELECTOR];
  if (cual === "doce") return [...LOS_DOCE];
  return String(cual).split(",").map((j) => j.trim()).filter(Boolean);
}
