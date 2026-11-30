/**
 * Qué nombres de archivo acepta el guion de subida de la música (`subir.mjs`): solo pistas por secciones, completas.
 * Sin disco ni red, para probarlo solo (`src/nombres-de-pistas.test.ts`).
 *
 * Una pista se llama `<juego>-<versión>-<sección>.mp3`: el juego y la versión como los nombra su JSON en
 * `src/sonidos/pistas/` (por ejemplo `race` y `d2`) y la sección, una de `SECCIONES`. El nombre sin `.mp3` cabe en la
 * ruta que entrega el Worker (`RUTA` en `src/logica.ts`: letras minúsculas, números y guiones, hasta 32).
 */

/** Las secciones de una pista, en orden. Las mismas que `SECCIONES` en `src/sonidos/pistas.ts`. */
export const SECCIONES = ["entrada", "cuerpo", "subida", "golpe", "festejo"];

/** El nombre de una pista: juego, versión y sección. */
export const NOMBRE_DE_PISTA = /^([a-z]+)-([a-z0-9]+)-(entrada|cuerpo|subida|golpe|festejo)\.mp3$/;

/** El largo máximo del nombre sin `.mp3`, el que acepta la ruta del Worker. */
export const LARGO_MAXIMO = 32;

/**
 * Separa una lista de nombres de archivo en las pistas que se pueden subir, los nombres que no son de una pista y las
 * pistas a las que les falta alguna sección (como `race-d2 sin golpe, festejo`).
 *
 * @param {readonly string[]} nombres
 * @returns {{ pistas: string[], malos: string[], incompletas: string[] }}
 */
export function revisarNombres(nombres) {
  const malos = [];
  /** @type {Map<string, Set<string>>} */
  const secciones = new Map();
  const pistas = [];
  for (const nombre of nombres) {
    const partes = NOMBRE_DE_PISTA.exec(nombre);
    if (!partes || nombre.length - ".mp3".length > LARGO_MAXIMO) {
      malos.push(nombre);
      continue;
    }
    const [, juego, version, seccion] = partes;
    const clave = `${juego}-${version}`;
    const vistas = secciones.get(clave) ?? new Set();
    vistas.add(seccion);
    secciones.set(clave, vistas);
    pistas.push(nombre);
  }
  const incompletas = [...secciones]
    .filter(([, vistas]) => vistas.size < SECCIONES.length)
    .map(([clave, vistas]) => `${clave} sin ${SECCIONES.filter((s) => !vistas.has(s)).join(", ")}`);
  return { pistas, malos, incompletas };
}
