import { conPunto, esApodo, formasDeNombres, LARGO_GRUPO, sinAdornos } from "../games/formas-de-nombre";

/**
 * Los nombres de la foto cuando son varios y no entran completos: el primer nombre y el primer apellido de cada uno, con la misma regla
 * de los juegos (`games/formas-de-nombre.ts`), que es la única que acorta un nombre. Para una sola persona no se usa: ahí va siempre el
 * nombre como se anotó.
 */

const llano = (palabra: string): string => palabra.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/** Entre dos palabras, estas pueden ser el segundo nombre o el primer apellido (las dudosas de los juegos). */
const DUDOSOS = new Set("cruz flores paz martin santos vicente victoria franco simon laura rosario".split(" "));

/**
 * Si lo que quedó como apellido es una de las dudosas, venía justo después del nombre y detrás hay más, puede ser el segundo nombre: va
 * también lo que sigue, para no perder el apellido. `null` si no hay duda. Se mira lo que la regla dejó, sin tratamiento, emojis, apodo ni
 * paréntesis, y si no se encuentra va el nombre como se anotó.
 */
function conSuApellido(nombre: string): string | null {
  const f = formasDeNombres([nombre])[0], [primero = "", segundo = "", ...mas] = f?.apellido.split(" ") ?? [];
  if (!f || mas.length > 0 || !DUDOSOS.has(llano(segundo))) return null;
  const palabras = sinAdornos(nombre).replace(/\([^()]*\)|\[[^[\]]*\]/gu, " ").split(/\s+/u).filter((p, j) => /\p{L}/u.test(p) && (j === 0 || !esApodo(p))), i = palabras.indexOf(primero);
  if (i < 0 || !palabras.includes(segundo)) return nombre;
  if (palabras[i + 1] !== segundo || i + 2 >= palabras.length) return null;
  return f.dosApellidos === f.apellido ? nombre : f.dosApellidos;
}

/** Lo mismo con el apellido en su inicial, para donde no entra: «José Martín Q.». */
function conSuInicial(nombre: string): string | null {
  const ws = conSuApellido(nombre)?.split(" ");
  return ws ? [...ws.slice(0, 2), conPunto(ws[ws.length - 1] ?? "")].join(" ") : null;
}

/**
 * El primer nombre y el primer apellido. Uno de una o dos palabras queda como está, y uno con duda lleva lo que sigue (`conSuApellido`).
 *
 * Un grupo o una empresa no tiene primer nombre: su forma es la misma en todas partes, cortada a dos renglones de un juego. Acá se
 * perdía justo lo que lo distingue, que suele ir al final, así que uno largo va entero y la foto lo parte en renglones.
 */
export function nombreBreve(nombre: string): string {
  const f = formasDeNombres([nombre])[0];
  if (f && f.inicial === f.apellido && Array.from(f.entero).length > LARGO_GRUPO) return f.entero;
  return conSuApellido(nombre) ?? (f?.apellido || nombre);
}

/**
 * La forma breve de cada nombre de la lista. Si dos personas distintas quedarían escritas igual, las dos van completas: con la
 * foto nadie puede dudar de cuál de las dos ganó.
 */
export function nombresBreves(nombres: readonly string[]): string[] {
  const breves = nombres.map(nombreBreve);
  const de = new Map<string, Set<string>>();
  breves.forEach((b, i) => de.set(llano(b), (de.get(llano(b)) ?? new Set()).add(llano(nombres[i] ?? ""))));
  return breves.map((b, i) => ((de.get(llano(b))?.size ?? 0) > 1 ? (nombres[i] ?? "") : b));
}

/**
 * Los nombres de quienes se sumaron, en la pantalla grande de un stand: como en los juegos, con su primer apellido o con la inicial. Ahí hay
 * más lugar que en un juego: si lo que quedó como apellido puede ser un segundo nombre (Ana Victoria Condori), va también lo que sigue.
 * Dos que así se leerían igual van enteros.
 */
export function nombresEnPantalla(nombres: readonly string[], conInicial: boolean): string[] {
  const conDuda = nombres.map(conInicial ? conSuInicial : conSuApellido);
  const salen = formasDeNombres(nombres).map((f, i) => conDuda[i] || (conInicial ? f.inicial : f.apellido) || (nombres[i] ?? ""));
  return salen.map((x, i) => (conDuda[i] && salen.indexOf(x) !== salen.lastIndexOf(x) ? (nombres[i] ?? "") : x));
}
