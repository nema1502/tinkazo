/**
 * Los nombres de la foto cuando son varios y no entran completos: el primer nombre y el primer apellido de cada uno. Es la forma
 * que sigue diciendo quién es. Para una sola persona no se usa: ahí va siempre el nombre como se anotó.
 */

/** Las palabras que van pegadas a la que sigue: de los Ángeles es una sola. */
const PEGADAS = /^(?:de|del|la|las|los|y|da|do|dos|van|von|san|santa)$/iu;

/**
 * Los segundos nombres más comunes. Con tres palabras no se sabe si la del medio es otro nombre o ya el apellido: si está acá, es
 * un nombre (María José Gutiérrez es María Gutiérrez, y Ana Quispe Mamani es Ana Quispe).
 */
const SEGUNDOS_NOMBRES = new Set(
  (
    "alberto alejandra alejandro alfredo andrea andres angel angela angelica antonio armando beatriz carlos carmen carolina cecilia " +
    "cesar cristina daniel daniela david eduardo elena elizabeth enrique esteban eugenia felipe fernanda fernando francisco gabriel " +
    "gabriela guadalupe guillermo gustavo hugo ignacio ines isabel jesus jorge jose juan julia laura lucia luis luisa manuel marcela " +
    "marcelo maria mario marta martin mauricio mercedes miguel monica pablo patricia paola pedro rafael raul ricardo roberto " +
    "rocio rosa rosario ruben sebastian sergio silvia sofia susana teresa valentina veronica victor victoria ximena"
  ).split(" "),
);

const llano = (palabra: string): string => palabra.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/** El primer nombre y el primer apellido. Uno de una o dos palabras queda como está. */
export function nombreBreve(nombre: string): string {
  const partes: string[] = [];
  let antes = "";
  for (const palabra of nombre.normalize("NFC").split(/\s+/u).filter(Boolean)) {
    if (PEGADAS.test(palabra) && partes.length > 0) {
      antes += `${palabra} `;
      continue;
    }
    partes.push(antes + palabra);
    antes = "";
  }
  if (antes) partes.push(antes.trim());
  if (partes.length < 3) return partes.join(" ");
  const apellido = partes.length > 3 ? partes.length - 2 : SEGUNDOS_NOMBRES.has(llano(partes[1] ?? "")) ? 2 : 1;
  return `${partes[0]} ${partes[apellido]}`;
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
