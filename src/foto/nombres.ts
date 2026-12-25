import { formasDeNombres } from "../games/formas-de-nombre";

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
 * el apellido. Se mira lo que la regla dejó, sin tratamiento, emojis ni paréntesis.
 */
export function nombreBreve(nombre: string): string {
  const f = formasDeNombres([nombre])[0], [primero = "", segundo = "", ...mas] = f?.apellido.split(" ") ?? [];
  if (!f || mas.length > 0 || !DUDOSOS.has(llano(segundo))) return f?.apellido || nombre;
  const palabras = nombre.replace(/\([^()]*\)|\[[^[\]]*\]/gu, " ").split(/\s+/u).filter((p) => /\p{L}/u.test(p)), i = palabras.indexOf(primero);
  if (i < 0 || palabras[i + 1] !== segundo || i + 2 >= palabras.length) return f.apellido;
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
