import { comasPorJuntar } from "../../comas";
import { canonicalList } from "../../protocol/canonical";
import { traeVarias } from "../cuidado-lista";

/**
 * Agregar más suma, nunca pisa (#626, parte 5). Con la herramienta por momentos, un archivo o la lista de Luma que llegan con
 * nombres ya cargados se agregan al final de los que hay, sin repetir a nadie, como Pegar lista. Para empezar de cero está
 * Borrar la lista. Sin la bandera, un archivo reemplaza la lista como siempre (y deja Recuperar la lista anterior).
 *
 * La regla de cuándo se suma la pone `momentos.ts` al montarse, y la lee `participants.ts` al cargar un archivo: así ninguno de
 * los dos importa al otro. Lo que se suma vive aparte, sin página, para probarlo.
 */

let regla: () => boolean = () => false;

/** Desde ahora, una carga de archivo suma a la lista si `f` dice que sí. */
export function ponerCargaQueSuma(f: () => boolean): void {
  regla = f;
}

/** ¿La carga de un archivo se suma a la lista que ya hay? */
export const cargaQueSuma = (): boolean => regla();

/**
 * La lista `antes` con los renglones de `nueva` que traen a alguien que todavía no está, al final y en su orden. Se compara como
 * compara la lista que se sella (`canonicalList`): el mismo nombre escrito igual es la misma persona. «Mamani, Juan» y «Mamani,
 * Rosa» no son la misma: entran los dos renglones, y por la coma pregunta el cuadro. Tampoco «Ana» y «Ana, Beto, Carla». Devuelve también cuántos se sumaron,
 * como los cuenta esa lista: el que espera la respuesta por su coma todavía no es otro. Sin nada nuevo, la lista queda tal cual.
 */
export function sumarALaLista(antes: string, nueva: string): { texto: string; sumados: number } {
  const nuevas = filasNuevas(antes, nueva);
  if (nuevas.length === 0) return { texto: antes, sumados: 0 };
  const base = antes.trimEnd(), texto = base ? `${base}\n${nuevas.join("\n")}` : nuevas.join("\n");
  return { texto, sumados: canonicalList(texto).length - canonicalList(antes).length };
}

/** El renglón entero, si por su coma se pregunta («Mamani, Juan», «Ana, Beto, Carla»), o su nombre: así «Mamani, Rosa» se cuenta y se saca aparte de Juan. */
export function claveDelRenglon(renglon: string): string | undefined {
  return renglon.includes(",") && (traeVarias(renglon) || comasPorJuntar(renglon).renglones.length) ? renglon.replace(/\s+/g, " ").trim() : canonicalList(renglon)[0];
}
/** Las de cada renglón de una lista: con ellas se compara lo que trajo una carga (`nuevosPara`). */
export const clavesDeLaLista = (texto: string): Set<string> => new Set(texto.split(/\r?\n/).map(claveDelRenglon).filter((k) => k !== undefined));

/** Los renglones de `nueva` que traen a alguien que todavía no está en `antes`. */
function filasNuevas(antes: string, nueva: string): string[] {
  const ya = new Set(canonicalList(antes));
  const nuevas: string[] = [];
  const enteros = new Set<string>();
  /** Los renglones de «Apellido, Nombre» que ya están, por su apellido. */
  const conComa = new Map<string, Set<string>>();
  /** ¿Es otro que los que están, aunque se llame igual antes de la coma? Con `queda`, además se lo anota: solo el que está en la lista, o al traer lo mismo otra vez entraba el que se había dejado afuera. */
  const mirar = (renglon: string, queda: boolean): boolean => {
    const [antesDeLaComa] = canonicalList(renglon), entero = renglon.replace(/\s+/g, " ").trim();
    // «Ana, Beto, El Chino»: detrás de la coma hay más gente. El renglón entra entero, y el cuadro pregunta. «Ana, Equipo Rojo, Capitana» es Ana.
    if (traeVarias(renglon)) {
      const esNuevo = !enteros.has(entero);
      if (queda) enteros.add(entero);
      return esNuevo;
    }
    if (!antesDeLaComa || !renglon.includes(",") || !comasPorJuntar(renglon).renglones.length) return false;
    const otros = conComa.get(antesDeLaComa);
    if (queda) conComa.set(antesDeLaComa, new Set([...(otros ?? []), entero]));
    return !!otros && !otros.has(entero);
  };
  for (const renglon of antes.split(/\r?\n/)) mirar(renglon, true);
  for (const renglon of nueva.split(/\r?\n/)) {
    const [nombre] = canonicalList(renglon);
    if (!nombre || (ya.has(nombre) && !mirar(renglon, false))) continue;
    mirar(renglon, true);
    ya.add(nombre);
    nuevas.push(renglon.trim());
  }
  return nuevas;
}

/**
 * Los renglones de `nueva` que son una sola cifra (1 a 9, 0) y que la hoja todavía no tiene. La lista que se sella no los toma
 * como nombres, así que `sumarALaLista` no los suma: van aparte a la hoja, y el aviso de debajo ofrece ponerles el cero (#646).
 */
export function cifrasSueltas(antes: string, nueva: string): string[] {
  const ya = new Set(antes.split(/\r?\n/).map((r) => r.trim()));
  const out = new Set<string>();
  for (const renglon of nueva.split(/\r?\n/)) {
    const cifra = renglon.trim();
    if (/^\d$/.test(cifra) && !ya.has(cifra) && !ya.has(`0${cifra}`)) out.add(cifra);
  }
  return [...out];
}

/**
 * La hoja sin los renglones de esas cifras, una vez cada una y la última, como `quitarDeLaLista`. Si el aviso de debajo ya les puso el
 * cero (01), es el mismo renglón. Devuelve también cuántos se sacaron.
 */
export function quitarCifras(texto: string, cifras: ReadonlySet<string>): { texto: string; quitados: number } {
  const renglones = texto.split(/\r?\n/);
  let quitados = 0;
  for (const cifra of cifras) {
    let donde = renglones.length - 1;
    while (donde >= 0 && ![cifra, `0${cifra}`].includes(renglones[donde]?.trim() ?? "")) donde--;
    if (donde < 0) continue;
    renglones.splice(donde, 1);
    quitados++;
  }
  return quitados === 0 ? { texto, quitados } : { texto: renglones.join("\n"), quitados };
}

/**
 * A quiénes sumaría `nueva` sobre la lista `antes`: las personas (como las compara la lista que se sella) que todavía no están.
 * Es lo que una carga trae de verdad, para poder cambiarlo si se vuelve a editar su selección.
 */
export const nuevosPara = (antes: string, nueva: string): Set<string> => clavesDeLaLista(filasNuevas(antes, nueva).join("\n"));

/**
 * La lista sin las personas de `nombres`, una vez cada una. Si alguien está dos veces se saca la última, que es la que sumó el
 * archivo (lo que se suma va al final). Devuelve también cuántas se sacaron. Sin nadie para sacar, la lista queda tal cual.
 */
export function quitarDeLaLista(texto: string, nombres: ReadonlySet<string>): { texto: string; quitados: number } {
  const falta = new Set(nombres);
  const renglones = texto.split(/\r?\n/);
  const quedan: string[] = [];
  let quitados = 0;
  for (let i = renglones.length - 1; i >= 0; i--) {
    const renglon = renglones[i] ?? "";
    const nombre = claveDelRenglon(renglon);
    if (nombre !== undefined && falta.has(nombre)) {
      falta.delete(nombre);
      quitados++;
      continue;
    }
    quedan.push(renglon);
  }
  if (quitados === 0) return { texto, quitados: 0 };
  return { texto: quedan.reverse().join("\n"), quitados };
}
