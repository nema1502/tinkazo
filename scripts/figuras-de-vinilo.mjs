/**
 * Escribe `src/personajes/contornos.ts`: los contornos del muñeco de los juegos, en un solo texto. Se corre a mano cuando cambia una pieza
 * del muñeco o cómo se la sigue, y `figuras-de-vinilo.test.mjs` avisa si hace falta.
 *
 *   node scripts/figuras-de-vinilo.mjs
 */
import { writeFileSync } from "node:fs";
import { huellaDeLosMoldes, sacarContornos, TINTA } from "./lib/contornos-piezas.mjs";
import { escribirContornos } from "./lib/contornos-texto.mjs";

const salida = new URL("../src/personajes/contornos.ts", import.meta.url), texto = escribirContornos(sacarContornos(), TINTA);
writeFileSync(salida, `/**
 * Los contornos de los muñecos de \`src/games/tres/gente/\`, para dibujar a la misma persona donde no hay 3D. Los escribe
 * \`scripts/figuras-de-vinilo.mjs\` y los lee \`leer\`, en \`trazos.ts\`: una pieza después de la otra, en el orden de \`CON_CONTORNO\`. No se tocan a mano.
 *
 * Huella: ${huellaDeLosMoldes()}
 */
export const CONTORNOS = ${JSON.stringify(texto)};
`);
console.log(`${texto.length} letras`);
