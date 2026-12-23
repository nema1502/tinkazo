/**
 * Los nombres en la vista de frente (los últimos tres segundos), puro y sin DOM: en renglones parejos encima de las cabezas, del mismo tamaño y quietos.
 * Bajan de a un renglón de izquierda a derecha y vuelven a empezar: el orden es el de los carriles y nada dice quién va adelante.
 *
 * Es el momento en que la sala busca su nombre, así que manda que se lea: ninguno pisa a otro (con todo lo que ocupa, también la cara que asoma) y
 * ninguno tapa el cartel de la meta. En una pantalla angosta los carriles quedan pegados: van sin la cara, que ya está abajo en grande, y si con el
 * apellido hacen falta más de tres renglones pasan todos juntos al nombre y la inicial. Se decide una vez, con el corte, y no cambia mientras corren.
 */

/** Más renglones que estos son una lista, y ya no se sabe de quién es cada uno. */
export const RENGLONES_DE_FRENTE = 3;

/** Un nombre en la fila: dónde está la cabeza de su llama y cuánto ocupa a cada lado de ella, en píxeles. */
export interface NombreDeFrente { x: number; izq: number; der: number }

export interface Hoja {
  /** El ancho de la pantalla, lo que se deja en el borde y entre dos nombres. */
  ancho: number;
  borde: number;
  aire: number;
  /** Lo que mide un carril en la pantalla. */
  carrilPx: number;
}

/** Si los de un mismo renglón entran uno al lado del otro. */
const entraALoAncho = (anchos: readonly number[], renglones: number, o: Hoja): boolean =>
  Array.from({ length: renglones }, (_, j) => anchos.filter((_a, i) => i % renglones === j)).every((fila) => fila.reduce((a, w) => a + w + o.aire, -o.aire) <= o.ancho - 2 * o.borde);

/** Cuántos renglones hacen falta para que cada nombre quede encima de su carril y los de un mismo renglón entren en la pantalla. */
export function renglonesPara(anchos: readonly number[], o: Hoja): number {
  const n = anchos.length, mayor = Math.max(0, ...anchos);
  let r = Math.max(1, Math.min(n, Math.ceil((mayor + o.aire) / Math.max(1, o.carrilPx))));
  while (r < n && !entraALoAncho(anchos, r, o)) r++;
  return r;
}

/**
 * Con qué forma del nombre van todos y en cuántos renglones. `formas` son las que se pueden usar, de la más larga a la más corta, con el ancho de cada
 * nombre y lo que mide un renglón. `libre` es el alto que hay entre las cabezas y lo que no se tapa. Queda la primera que entra. Si no entra ninguna, la
 * más corta en los renglones que haya, un poco corrida de su carril pero en el mismo orden: es lo que pasa en un celular acostado, ancho y bajo.
 */
export function formaDeFrente(formas: readonly { anchos: readonly number[]; renglon: number }[], libre: number, o: Hoja): { forma: number; renglones: number } {
  const planes = formas.map((f, forma) => ({ forma, renglones: renglonesPara(f.anchos, o), caben: Math.floor(libre / f.renglon) }));
  const elegido = planes.find((p) => p.renglones <= RENGLONES_DE_FRENTE && p.renglones <= p.caben) ?? planes.at(-1);
  if (!elegido) return { forma: 0, renglones: 1 };
  const { forma, renglones, caben } = elegido;
  for (let r = Math.max(1, caben); r < renglones; r++) if (entraALoAncho(formas[forma]!.anchos, r, o)) return { forma, renglones: r };
  return { forma, renglones };
}

/** Si a una llama se la ve, aunque la corte el borde de la pantalla: entonces lleva su nombre. */
export const asomaDeFrente = (cabeza: { x: number; alto: number }, ancho: number): boolean => cabeza.x > -0.3 * cabeza.alto && cabeza.x < ancho + 0.3 * cabeza.alto;
/** Desde dónde se apilan los renglones: un poco encima de la cabeza más alta. */
export const techoDeFrente = (cabezas: readonly { y: number }[], u: number): number => Math.min(...cabezas.map((c) => c.y)) - 4 * u;
/**
 * El alto libre entre ese techo y lo que no se tapa: la barra de arriba y el cartel de la meta. El de la salida, que queda allá al fondo, de frente está de
 * canto: más alto que ancho, no se lee, y no le quita lugar a nadie.
 */
export const libreDeFrente = (techo: number, arriba: number, letreros: readonly { x0: number; x1: number; y0: number; y1: number }[], aire: number): number =>
  techo - Math.max(arriba, ...letreros.filter((c) => c.x1 - c.x0 > c.y1 - c.y0 && c.y0 < techo).map((c) => c.y1 + aire));
/** El centro de una ficha de `alto` en su renglón, contado desde abajo. `mide` es lo que ocupa un renglón con su aire. */
export const alturaDeFrente = (techo: number, renglon: number, mide: number, alto: number, aire: number): number => techo - aire / 2 - renglon * mide - alto / 2;

/**
 * Dónde va cada nombre, de izquierda a derecha: su renglón, contado desde abajo, y su centro. Lo más cerca que se puede de su llama, adentro de la
 * pantalla y sin pisarse: los que se tocan se corren entre todos lo mismo para cada lado.
 */
export function lugaresDeFrente(nombres: readonly NombreDeFrente[], renglones: number, o: Hoja): { renglon: number; x: number }[] {
  const lugares = nombres.map((f, i) => ({ ...f, renglon: renglones - 1 - (i % renglones) }));
  for (let r = 0; r < renglones; r++) {
    const fila = lugares.filter((f) => f.renglon === r);
    // Contados desde el primero, cada uno tiene su lugar si van todos pegados. Lo que falta decidir es cuánto se separa de ahí, que nunca baja.
    let pegado = 0;
    const grupos: { suma: number; quienes: { f: (typeof fila)[number]; pegado: number }[] }[] = [];
    fila.forEach((f, i) => {
      if (i) pegado += fila[i - 1]!.der + o.aire + f.izq;
      grupos.push({ suma: f.x - pegado, quienes: [{ f, pegado }] });
      for (let g = grupos.length - 1; g > 0; g--) {
        const a = grupos[g - 1]!, b = grupos[g]!;
        if (a.suma / a.quienes.length <= b.suma / b.quienes.length) break;
        a.suma += b.suma;
        a.quienes.push(...b.quienes);
        grupos.pop();
      }
    });
    const desde = o.borde + (fila[0]?.izq ?? 0), hasta = o.ancho - o.borde - (fila.at(-1)?.der ?? 0) - pegado;
    for (const g of grupos) for (const q of g.quienes) q.f.x = Math.max(desde, Math.min(hasta, g.suma / g.quienes.length)) + q.pegado;
  }
  return lugares.map(({ renglon, x }) => ({ renglon, x }));
}
