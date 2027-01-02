/**
 * Qué renglón de la lista es el de quien se sumó con su celular, aunque quien atiende lo haya corregido a mano (una tilde, el apellido que
 * faltaba).
 *
 * La regla es una sola: su renglón es el que se escribió cuando llegó, y se lo sigue mientras lo editan. Un renglón que solo se parece es
 * de otra persona: buscando por parecido, al sacar a Juan se iba Juana, que estaba escrita a mano, y al celular de Juan se le decía que
 * había salido él.
 */

/** Dónde está hoy el renglón de alguien. */
export interface Seguido {
  /** El número de línea, `BUSCAR` si todavía no se lo ubicó, o `BORRADO`: lo que se escriba después es de otra persona. */
  linea: number;
  /** Lo que dice, o lo último que dijo. */
  dice: string;
}
export const BUSCAR = -1, BORRADO = -2;

/**
 * El cuadro cambió: cada renglón se sigue en su lugar. Si se escribió en una sola línea es una corrección, y sigue siendo de la misma
 * persona. Con varias a la vez (se ordenó la lista, se pegó otra), o si no fue escribiendo ahí (`escrito`: sacar a uno con su cruz y sumar
 * a otro también cambia una línea), vale solo la que dice lo mismo, y la que se fue no se busca más.
 *
 * `editando`: el cursor sigue en el cuadro. Un renglón vacío ahí es un paso de la corrección (se borra todo y se escribe de nuevo): sigue
 * siendo suyo hasta que la línea se va o se sale del cuadro con ella vacía.
 */
export function seguirRenglones(antes: readonly string[], ahora: readonly string[], van: readonly Seguido[], escrito: boolean, editando = escrito): void {
  const corto = Math.min(antes.length, ahora.length);
  let arriba = 0, abajo = 0;
  while (arriba < corto && antes[arriba] === ahora[arriba]) arriba++;
  while (abajo < corto - arriba && antes[antes.length - 1 - abajo] === ahora[ahora.length - 1 - abajo]) abajo++;
  const unaSola = escrito && antes.length - arriba - abajo === 1 && ahora.length - arriba - abajo === 1;
  const tomadas = new Set<number>(), sinLugar: Seguido[] = [];
  for (const x of van) {
    if (x.linea === BORRADO) continue;
    if (x.linea >= antes.length - abajo) x.linea += ahora.length - antes.length;
    else if (x.linea < 0 || (x.linea >= arriba && !unaSola)) {
      sinLugar.push(x);
      continue;
    }
    tomadas.add(x.linea);
  }
  for (const x of sinLugar) {
    let i = ahora.length - 1;
    while (i >= 0 && (tomadas.has(i) || ahora[i]?.trim() !== x.dice)) i--;
    if (i >= 0) tomadas.add(i);
    // Al que recién llega se lo sigue buscando: su renglón puede estar por escribirse.
    x.linea = i >= 0 ? i : x.linea === BUSCAR ? BUSCAR : BORRADO;
  }
  for (const x of van) {
    if (x.linea < 0) continue;
    const dice = ahora[x.linea]?.trim();
    if (dice) x.dice = dice;
    else if (!editando) x.linea = BORRADO;
  }
}

/** Quien se sumó: cómo se anotó y qué dice hoy su renglón, si se lo pudo seguir. */
export interface Suyo {
  nombre: string;
  renglon?: string;
}

/** El nombre sin tildes, mayúsculas, espacios ni signos. Vuelve a juntar las letras: una sílaba coreana es una, no tres. */
const llano = (s: string): string => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").normalize("NFC").toLocaleLowerCase("es");

/**
 * Dónde está su renglón, o -1. El que se siguió, si todavía es su nombre corregido. Si no, el que está igual, o el único que solo cambia en
 * una tilde, una mayúscula o un signo. El de otra persona nunca es el suyo.
 */
export function renglonDe(q: Suyo, renglones: readonly string[], otros: readonly Suyo[]): number {
  const seguido = q.renglon;
  if (seguido !== undefined && esSuNombre(q.nombre, seguido)) {
    const i = renglones.findIndex((r) => r.trim() === seguido);
    if (i >= 0) return i;
  }
  const igual = renglones.findIndex((r) => r.trim() === q.nombre);
  if (igual >= 0 && !otros.some((o) => o.renglon === q.nombre && o.nombre !== q.nombre)) return igual;
  const suyo = llano(q.nombre), deOtros = new Set(otros.map((o) => o.renglon ?? o.nombre)), van = renglones.flatMap((r, i) => (suyo && llano(r) === suyo && !deOtros.has(r.trim()) ? [i] : []));
  return van.length === 1 ? (van[0] ?? -1) : -1;
}

/** Si lo que dice el renglón que se siguió es su nombre, igual o corregido. Escribir a otra persona encima lo deja de ser. */
export function esSuNombre(nombre: string, renglon: string): boolean {
  const suyo = llano(nombre);
  return renglon === nombre || (suyo !== "" && llano(renglon) === suyo) || corregido(nombre, renglon);
}

/** Cuántas letras hay que cambiar para pasar de uno a otro. */
function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva.push(Math.min((fila[j] ?? 0) + 1, (nueva[j - 1] ?? 0) + 1, (fila[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    fila = nueva;
  }
  return fila[b.length] ?? 0;
}

const palabras = (s: string): string[] => s.split(/\s+/u).map(llano).filter((p) => p.length > 2);

/** Si una es la otra con una letra cambiada, de más, de menos o de lugar. Con tres letras o menos ya puede ser otra. */
function unaLetra(x: string, y: string): boolean {
  const deLugar = x.length === y.length && [...x].sort().join("") === [...y].sort().join("");
  return x === y || (Math.max(x.length, y.length) > 3 && distancia(x, y) <= (deLugar ? 2 : 1));
}

/** Si son las mismas letras con dos seguidas dadas vuelta: Jaun por Juan. */
function dadasVuelta(x: string, y: string): boolean {
  const i = [...x].findIndex((c, k) => c !== y[k]);
  return i >= 0 && x.slice(0, i) + (x[i + 1] ?? "") + x[i] + x.slice(i + 2) === y;
}

/** Nombres de verdad que solo cambian en dos letras dadas vuelta: entre ellos no es una corrección. */
const DOS_NOMBRES = ["maira", "maria", "daina", "diana"];
/** Una inicial, un apellido muy corto o un número: con uno distinto ya es otra persona (Juan P. y Juan M., Ana Li y Ana Wu, Ana 1 y Ana 2). */
const esCorta = (p: string): boolean => p.length < 3 || /\d/.test(p);

/**
 * Si lo que dice su renglón es su nombre corregido: el mismo con palabras de más o de menos (el apellido que faltaba), con su apellido en
 * una inicial o entero, o con una letra corregida en el apellido. El primer nombre tiene que ser el mismo, o dos letras dadas vuelta: con una más o una cambiada ya puede ser
 * otra persona escrita encima (Juana por Juan, Mario por María), y no hay cómo saberlo.
 */
function corregido(nombre: string, renglon: string): boolean {
  const una = nombre.split(/\s+/u).map(llano).filter(Boolean), otra = renglon.split(/\s+/u).map(llano).filter(Boolean);
  const suyo = una[0] ?? "", dice = otra[0] ?? "";
  if (suyo !== dice && (!dadasVuelta(suyo, dice) || (DOS_NOMBRES.includes(suyo) && DOS_NOMBRES.includes(dice)))) return false;
  const faltan = una.slice(1).filter((p) => !otra.includes(p)), sobran = otra.slice(1).filter((p) => !una.includes(p));
  const [pocas, muchas] = faltan.length < sobran.length ? [faltan, sobran] : [sobran, faltan];
  // Con todas las del otro, o con la inicial de las que cambian: Juan P. y Juan Pérez.
  if (suyo === dice && pocas.every((p) => muchas.some((q) => (p.length === 1 && q.startsWith(p)) || (q.length === 1 && p.startsWith(q))))) return true;
  if (faltan.some(esCorta) && sobran.some(esCorta)) return false;
  return unaLetra(llano(nombre), llano(renglon)) || (una.length === otra.length && una.every((p, i) => unaLetra(p, otra[i] ?? "")));
}

/**
 * Si en su renglón puede seguir estando él: comparten una palabra, o cambian una o dos letras. En un nombre de dos o tres letras (los
 * chinos, Ana) una sola ya puede ser otra persona: tampoco alcanza para decir que es suyo ni que no está.
 */
export function puedeSerSuyo(nombre: string, renglon: string): boolean {
  const suyas = palabras(nombre), a = llano(nombre), b = llano(renglon), largo = Math.max(a.length, b.length);
  return palabras(renglon).some((p) => suyas.includes(p)) || (largo > 1 && distancia(a, b) <= (largo > 3 ? 2 : 1));
}
