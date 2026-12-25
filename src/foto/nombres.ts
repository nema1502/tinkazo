import { esApodo, formasDeNombres, LARGO_GRUPO, sinAdornos } from "../games/formas-de-nombre";

/**
 * Los nombres de la foto cuando son varios y no entran completos: el primer nombre y el primer apellido de cada uno, con la misma regla
 * de los juegos (`games/formas-de-nombre.ts`), que es la única que acorta un nombre. Para una sola persona no se usa: ahí va siempre el
 * nombre como se anotó.
 */

const llano = (palabra: string): string => palabra.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/** Entre dos palabras, estas pueden ser el segundo nombre o el primer apellido (las dudosas de los juegos). */
const DUDOSOS = new Set("cruz flores paz martin santos vicente victoria franco simon".split(" "));

/**
 * El primer nombre y el primer apellido. Uno de una o dos palabras queda como está. Si lo que quedó como apellido es una de las dudosas,
 * venía justo después del nombre y detrás hay más, puede ser el segundo nombre: va también lo que sigue, porque la foto no puede perder
 * el apellido. Se mira lo que la regla dejó, sin tratamiento, emojis, apodo ni paréntesis, y si no se encuentra va el nombre como se anotó.
 *
 * Un grupo o una empresa no tiene primer nombre: su forma es la misma en todas partes, cortada a dos renglones de un juego. Acá se
 * perdía justo lo que lo distingue, que suele ir al final, así que uno largo va entero y la foto lo parte en renglones.
 */
export function nombreBreve(nombre: string): string {
  const f = formasDeNombres([nombre])[0];
  if (f && f.inicial === f.apellido && Array.from(f.entero).length > LARGO_GRUPO) return f.entero;
  const [primero = "", segundo = "", ...mas] = f?.apellido.split(" ") ?? [];
  if (!f || mas.length > 0 || !DUDOSOS.has(llano(segundo))) return f?.apellido || nombre;
  const palabras = sinAdornos(nombre).replace(/\([^()]*\)|\[[^[\]]*\]/gu, " ").split(/\s+/u).filter((p, j) => /\p{L}/u.test(p) && (j === 0 || !esApodo(p))), i = palabras.indexOf(primero);
  if (i < 0 || !palabras.includes(segundo)) return nombre;
  if (palabras[i + 1] !== segundo || i + 2 >= palabras.length) return f.apellido;
  return f.dosApellidos === f.apellido ? nombre : f.dosApellidos;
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
