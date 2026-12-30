import { EVENTO_COMO_UNO_DESDE_S } from "./evento-desde";
import { NOCHE_MAX_TANDAS, type SorteoDeOtraParte, type TandaHermana, type TandasDeLaNoche } from "./protocol/noche";

/**
 * La noche completa a la vista (docs/evento.md, La noche): qué sellos hizo la misma
 * cuenta alrededor de un evento y cuáles faltan en lo que se compartió.
 *
 * Con el contrato de hoy cada tanda es un sello aparte. Si el evento cuenta como uno,
 * sellar varias listas esa noche y mostrar solo la que conviene sale gratis. La
 * defensa es que la página del evento y Comprobar busquen en la red todos los sellos
 * de esa cuenta en la noche (del contrato y, cuando eso vence, del historial) y muestren
 * lo que no está:
 *
 * - en amarillo, solo un sorteo que se hizo en el tramo del evento y no está en él
 * - sin color, un sorteo que se hizo fuera de ese tramo (puede ser otro evento)
 * - sin acusar, un sello que nunca se sorteó (pasa: una lista que se corrigió antes de sortear)
 * - como lo que es, un sello del que no se pudo saber si se sorteó
 *
 * Todo es puro: recibe lo leído y decide. Leer la red es de `stellar/seals.ts` y de
 * `stellar/historial-noche.ts`.
 */

/**
 * Las horas de una noche: lo que se mira antes del primer sello del evento y después del último. Un evento son sus
 * sorteos con pausas de 12 horas o menos (`ui/agrupar.ts`), así que puede durar más de 12 horas: la noche va del
 * primero menos 12 horas al último más 12.
 */
export const NOCHE_HORAS = 12;
export const NOCHE_SEGUNDOS = NOCHE_HORAS * 3600;
/**
 * Media hora. Es lo que se mira después del último sello del evento para el amarillo, y también antes del primero en un
 * evento de cuando cada sello costaba el suyo: ahí un sorteo de horas antes ya se había pagado aparte.
 */
export const MARGEN_DEL_EVENTO_S = 30 * 60;
/**
 * Lo que se mira antes del primer sello del evento para el amarillo. Desde que un evento entero cuenta como uno
 * (`EVENTO_COMO_UNO_DESDE_S`), las 12 horas enteras: todo lo que una persona sella en ese rato puede costarle un solo
 * sorteo, así que sellar desde las 7 y mostrar solo desde las 9 también sale gratis. Lo decide el primer sorteo que se
 * muestra: un evento de antes sigue con la media hora, así que su enlace ya compartido dice lo mismo que decía abierto
 * con `?noche=1`. Sin ese parámetro puede decir más que entonces, porque la noche no se miraba y ahora se mira sola.
 */
export const antesDelEvento = (primero: number): number => (primero >= EVENTO_COMO_UNO_DESDE_S ? NOCHE_SEGUNDOS : MARGEN_DEL_EVENTO_S);
// El aviso de otra cuenta con la misma jugada vive aparte: la página del evento lo usa también sin la noche a la vista.
export { RONDAS_CERCANAS, cercanosDe } from "./cercanos";

/** Un sello de la noche, leído del contrato (con número y si se sorteó) o del historial (con su transacción). */
export interface SelloDeLaNoche {
  /** El número del sorteo en su contrato. El historial no lo trae. */
  id?: string;
  contract?: string;
  /** El hash de la transacción interior del sello. El contrato no lo guarda. */
  stx?: string;
  organizer: string;
  listHash: string;
  round: number;
  count: number;
  /** Cuándo se selló, en segundos. */
  sealedAt: number;
  /** Si se sorteó. `null`: no se pudo saber (del historial, sin el sorteo entre las cuentas leídas). */
  drawn: boolean | null;
}

export interface Noche {
  organizer: string;
  /** Lo que se miró: de 12 horas antes del primer sello del evento a 12 horas después del último. */
  desde: number;
  hasta: number;
  /** Los sellos de la cuenta que están en el evento. */
  enElEvento: SelloDeLaNoche[];
  /**
   * Se sortearon, no están en el evento y caen en su tramo: de 12 horas antes de la primera tanda (media hora, en un
   * evento de antes: `antesDelEvento`) a 12 horas después de ella, o a media hora después de la última si el evento dura
   * más. Esto es el amarillo.
   */
  escondidos: SelloDeLaNoche[];
  /** Se sortearon y no están en el evento, pero caen lejos de sus tandas: puede ser otro evento de la cuenta. Sin color. */
  fuera: SelloDeLaNoche[];
  /** Se sellaron y no se sortearon. */
  sinSortear: SelloDeLaNoche[];
  /** Se sellaron y no se sabe si se sortearon. */
  sinSaber: SelloDeLaNoche[];
  /** Falso si la lectura se cortó antes del final de la noche: puede haber más. */
  completo: boolean;
  /**
   * Los que el enlace de evento dice que van en otra de sus partes (`conOtrasPartes`): un evento largo se parte en
   * varios enlaces. No son amarillo, y tampoco están acá: se dicen sin color.
   */
  enOtraParte?: SelloDeLaNoche[];
  /**
   * Están entre los sorteos del enlace del evento, pero la página no pudo comprobarlos (`conLosDelEnlace`). No faltan, y
   * tampoco se dan por vistos: su tarjeta dice qué pasó. Sin color.
   */
  sinComprobar?: SelloDeLaNoche[];
  /** Están entre los sorteos del enlace del evento y no cuadran (`conLosDelEnlace`): su tarjeta dice por qué. Sin color. */
  noCuadran?: SelloDeLaNoche[];
}

/**
 * Cómo nombra el enlace del evento a uno de sus sorteos, se haya podido comprobar o no: la huella de su lista con su
 * ronda, y su número y la transacción de su sello si los trae.
 */
export interface SorteoDelEnlace {
  listHash: string;
  round: number;
  id?: string;
  contract?: string;
  stx?: string;
  /** Se comprobó y no cuadra. */
  mal?: boolean;
}

/** Cómo se reconoce un sello del evento: por su número, por su transacción o por la huella con la ronda. */
type Marca = Set<string>;

function clavesDe(s: Pick<SelloDeLaNoche, "id" | "contract" | "stx" | "listHash" | "round">): string[] {
  return [
    ...(s.id ? [`id:${s.contract ?? ""}:${s.id}`] : []),
    ...(s.stx ? [`tx:${s.stx.toLowerCase()}`] : []),
    `lr:${s.listHash.toLowerCase()}:${s.round}`,
  ];
}

function marcaDe(sellos: readonly SelloDeLaNoche[]): Marca {
  return new Set(sellos.flatMap(clavesDe));
}

const porHora = (a: SelloDeLaNoche, b: SelloDeLaNoche): number => a.sealedAt - b.sealedAt || Number(a.id ?? 0) - Number(b.id ?? 0);

/**
 * Lo que se mira de una cuenta (`desde` a `hasta`: de 12 horas antes del primer sello del evento a 12 horas después
 * del último) y el tramo del evento, donde un sorteo que falta es amarillo (`antesDelEvento` antes del primero, y hasta
 * 12 horas después del primero o media hora después del último, lo que caiga más tarde).
 */
export function ventanaDeLaNoche(delEvento: readonly Pick<SelloDeLaNoche, "sealedAt">[]): { desde: number; hasta: number; tramo: { desde: number; hasta: number } } {
  const horas = delEvento.map((s) => s.sealedAt);
  const primero = Math.min(...horas);
  const ultimo = Math.max(...horas);
  return {
    desde: primero - NOCHE_SEGUNDOS,
    hasta: ultimo + NOCHE_SEGUNDOS,
    tramo: { desde: primero - antesDelEvento(primero), hasta: Math.max(primero + NOCHE_SEGUNDOS, ultimo + MARGEN_DEL_EVENTO_S) },
  };
}

/**
 * La noche de una cuenta. `delEvento` son los sellos del evento de esa cuenta (marcan la noche y lo que ya está);
 * `todos`, lo leído de la red, de cualquier cuenta. Lo de otra cuenta o fuera de las 12 horas no cuenta, y un mismo
 * sello leído dos veces cuenta una. `ignorar`: huellas que no dicen nada (la lista de ejemplo del sitio).
 */
export function revisarNoche(
  organizer: string,
  delEvento: readonly SelloDeLaNoche[],
  todos: readonly SelloDeLaNoche[],
  o: { ignorar?: ReadonlySet<string>; completo?: boolean } = {},
): Noche {
  if (delEvento.length === 0) return { organizer, desde: NaN, hasta: NaN, enElEvento: [], escondidos: [], fuera: [], sinSortear: [], sinSaber: [], completo: false };
  const { desde, hasta, tramo } = ventanaDeLaNoche(delEvento);
  const marca = marcaDe(delEvento);
  const vistos = new Set<string>();
  const noche: Noche = { organizer, desde, hasta, enElEvento: [], escondidos: [], fuera: [], sinSortear: [], sinSaber: [], completo: o.completo ?? true };
  for (const s of [...todos].sort(porHora)) {
    if (s.organizer !== organizer || !(s.sealedAt >= desde && s.sealedAt <= hasta)) continue;
    const claves = clavesDe(s);
    if (claves.some((c) => vistos.has(c))) continue;
    for (const c of claves) vistos.add(c);
    if (claves.some((c) => marca.has(c))) noche.enElEvento.push(s);
    else if (o.ignorar?.has(s.listHash.toLowerCase())) continue;
    else if (s.drawn === true) (s.sealedAt >= tramo.desde && s.sealedAt <= tramo.hasta ? noche.escondidos : noche.fuera).push(s);
    else if (s.drawn === false) noche.sinSortear.push(s);
    else noche.sinSaber.push(s);
  }
  return noche;
}

/**
 * La noche de una parte de un evento que va en varios enlaces: los sellos que el enlace dice que van en las otras
 * partes (por su contrato y su número, o por el hash del sello) dejan de faltar y pasan a `enOtraParte`. Lo escribe
 * quien arma el enlace, como las tandas hermanas: por eso no dan verde (la página del evento deja el veredicto en
 * amarillo suave mientras haya alguno), solo sacan el amarillo de acusar de lo que el mismo evento dice tener en otro
 * enlace, y la página lo muestra para que se pidan las otras partes.
 */
export function conOtrasPartes(n: Noche, otras: readonly SorteoDeOtraParte[]): Noche {
  if (!otras.length) return n;
  const nombrado = (s: SelloDeLaNoche): boolean =>
    otras.some((o) => (!!o.stx && !!s.stx && s.stx.toLowerCase() === o.stx) || (!!o.id && !!o.contract && s.id === o.id && s.contract === o.contract));
  const quedan = (lista: SelloDeLaNoche[]): SelloDeLaNoche[] => lista.filter((s) => !nombrado(s));
  const movidos = [...n.escondidos, ...n.fuera, ...n.sinSortear, ...n.sinSaber].filter(nombrado);
  if (!movidos.length) return n;
  return {
    ...n,
    escondidos: quedan(n.escondidos),
    fuera: quedan(n.fuera),
    sinSortear: quedan(n.sinSortear),
    sinSaber: quedan(n.sinSaber),
    enOtraParte: [...(n.enOtraParte ?? []), ...movidos].sort(porHora),
  };
}

/**
 * La noche con los sorteos que muestra el enlace del evento y que no se pudieron comprobar. Un sello es del evento si es
 * uno de sus sorteos, por número, por transacción o por la huella con la ronda, no solo si se atestiguó: el que coincide
 * sale del amarillo y de lo demás y pasa a `sinComprobar`. No da verde ni pasa a `enElEvento`: cada sorteo se sigue
 * juzgando en su tarjeta, y uno con otra lista ya sale en rojo. El que se comprobó y no cuadra va a `noCuadran`: de ese
 * no se puede decir que no se pudo comprobar.
 */
export function conLosDelEnlace(n: Noche, delEnlace: readonly SorteoDelEnlace[]): Noche {
  if (!delEnlace.length) return n;
  const marca = new Set(delEnlace.flatMap(clavesDe));
  const nombrado = (s: SelloDeLaNoche): boolean => clavesDe(s).some((c) => marca.has(c));
  const quedan = (lista: SelloDeLaNoche[]): SelloDeLaNoche[] => lista.filter((s) => !nombrado(s));
  const movidos = [...n.escondidos, ...n.fuera, ...n.sinSortear, ...n.sinSaber].filter(nombrado);
  if (!movidos.length) return n;
  const malas = new Set(delEnlace.filter((s) => s.mal).flatMap(clavesDe));
  const noCuadra = (s: SelloDeLaNoche): boolean => clavesDe(s).some((c) => malas.has(c));
  return {
    ...n,
    escondidos: quedan(n.escondidos),
    fuera: quedan(n.fuera),
    sinSortear: quedan(n.sinSortear),
    sinSaber: quedan(n.sinSaber),
    sinComprobar: [...(n.sinComprobar ?? []), ...movidos.filter((s) => !noCuadra(s))].sort(porHora),
    noCuadran: [...(n.noCuadran ?? []), ...movidos.filter(noCuadra)].sort(porHora),
  };
}

/**
 * Si el nombre de un enlace de evento termina en la parte que le pone la herramienta ("Meetup: Parte 2 de 3", o "Part 2
 * of 3" en inglés). Sin expresiones regulares sobre un texto que llega de un enlace: se mira la última frase a mano.
 */
export function esUnaParte(titulo: string): boolean {
  const corte = titulo.lastIndexOf(":");
  const cola = (corte < 0 ? titulo : titulo.slice(corte + 1)).trim().split(" ").filter((w) => w !== "");
  if (cola.length !== 4) return false;
  const [palabra, i, de, total] = cola;
  const nombre = (palabra === "Parte" && de === "de") || (palabra === "Part" && de === "of");
  const a = Number(i);
  const b = Number(total);
  return nombre && Number.isInteger(a) && Number.isInteger(b) && b >= 2 && a >= 1 && a <= b;
}

/**
 * La noche de una parte de un evento en varios enlaces que no nombra a las otras partes (`otras`): así son todos los
 * enlaces en partes que se armaron sin la noche a la vista. Un sorteo hecho en el tramo puede ir en otra parte, así que
 * no se puede decir que falta: pasa de `escondidos` a `fuera`, sin color. `movidos`: cuántos pasaron.
 */
export function sinAcusarSinLasOtras(n: Noche): { noche: Noche; movidos: number } {
  if (!n.escondidos.length) return { noche: n, movidos: 0 };
  return { noche: { ...n, escondidos: [], fuera: [...n.fuera, ...n.escondidos].sort(porHora) }, movidos: n.escondidos.length };
}

/**
 * Lo que dice el veredicto de las noches de un evento: `falta` si alguna tiene un sorteo hecho que no está,
 * `sin-mirar` si no se pudo mirar alguna (o ninguna), y `completa` si no. `sinMirar`: cuántas cuentas no se pudieron leer.
 */
export function veredictoDeLaNoche(noches: readonly Noche[], o: { sinMirar?: number } = {}): "completa" | "falta" | "sin-mirar" {
  if (noches.some((n) => n.escondidos.length > 0)) return "falta";
  if (noches.length === 0 || (o.sinMirar ?? 0) > 0) return "sin-mirar";
  return "completa";
}

/**
 * Si todo lo que falta se selló después del último sorteo del enlace, en cada cuenta: entonces puede ser una tanda que se
 * hizo después de armar el enlace. Cambia solo el texto del amarillo.
 */
export function faltanSoloDespues(noches: readonly Noche[]): boolean {
  const conFalta = noches.filter((n) => n.escondidos.length > 0);
  return (
    conFalta.length > 0 &&
    conFalta.every((n) => {
      const delEnlace = [...n.enElEvento, ...(n.sinComprobar ?? []), ...(n.noCuadran ?? []), ...(n.enOtraParte ?? [])];
      const ultimo = Math.max(...delEnlace.map((s) => s.sealedAt));
      return delEnlace.length > 0 && n.escondidos.every((s) => s.sealedAt > ultimo);
    })
  );
}

/** El número de tanda de cada sorteo del evento, por cuenta y por la hora del sello. Sin cuenta, o solo, `null`. */
export function tandasDelEvento(sellos: readonly { organizer?: string | undefined; sealedAt?: number | undefined }[]): ({ i: number; n: number } | null)[] {
  const grupos = new Map<string, number[]>();
  sellos.forEach((s, i) => {
    if (!s.organizer || s.sealedAt === undefined) return;
    const g = grupos.get(s.organizer) ?? [];
    g.push(i);
    grupos.set(s.organizer, g);
  });
  const out: ({ i: number; n: number } | null)[] = sellos.map(() => null);
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const orden = [...g].sort((a, b) => (sellos[a]?.sealedAt as number) - (sellos[b]?.sealedAt as number) || a - b);
    orden.forEach((idx, k) => (out[idx] = { i: k + 1, n: orden.length }));
  }
  return out;
}

/**
 * La tanda de un comprobante según sus hermanas, contando solo las que de verdad son de su cuenta (`deLaCuenta`,
 * leído de la red). `ajenas`: las que el enlace nombra y no aparecen ahí. `null` si el propio no está entre sus
 * hermanas o si queda una sola.
 *
 * `vista`: si se pudo buscar una hermana. Del historial no se lee todo (se lee una noche, y una hermana sin el hash
 * de su sello no se puede pedir sola): una que no aparece y no se pudo buscar no es ajena, se cuenta en `sinVer`.
 * Sin `vista`, todas se buscaron (lo leído del contrato).
 */
export function tandaDelComprobante(
  propio: SelloDeLaNoche,
  contrato: string | undefined,
  hermanas: readonly TandaHermana[],
  deLaCuenta: readonly SelloDeLaNoche[],
  o: { vista?: (h: TandaHermana) => boolean } = {},
): { i: number; n: number; ajenas: number; sinVer?: number } | null {
  const buscar = (h: TandaHermana): SelloDeLaNoche | undefined =>
    deLaCuenta.find(
      (s) =>
        s.organizer === propio.organizer &&
        ((!!h.id && s.id === h.id && (s.contract ?? contrato) === contrato) || (!!h.stx && !!s.stx && s.stx.toLowerCase() === h.stx)),
    );
  const confirmadas: SelloDeLaNoche[] = [];
  let ajenas = 0;
  let sinVer = 0;
  for (const h of hermanas) {
    const s = buscar(h);
    if (!s && o.vista && !o.vista(h)) sinVer++;
    else if (!s) ajenas++;
    else if (!confirmadas.includes(s)) confirmadas.push(s);
  }
  const clavesPropias = new Set(clavesDe({ ...propio, contract: propio.contract ?? contrato }).filter((c) => !c.startsWith("lr:")));
  const yo = confirmadas.find((s) => clavesDe({ ...s, contract: s.contract ?? contrato }).some((c) => clavesPropias.has(c)));
  if (!yo || confirmadas.length < 2) return null;
  const orden = [...confirmadas].sort(porHora);
  return { i: orden.indexOf(yo) + 1, n: orden.length, ajenas, ...(sinVer ? { sinVer } : {}) };
}

/**
 * La noche de un comprobante con sus tandas hermanas: las que nombra el enlace y son de verdad de esa cuenta pasan a
 * estar en el evento. Las demás siguen como estaban (un sorteo hecho que el enlace no nombra, en amarillo).
 */
export function conHermanas(n: Noche, contrato: string | undefined, hermanas: readonly TandaHermana[]): Noche {
  const nombrada = (s: SelloDeLaNoche): boolean =>
    hermanas.some((h) => (!!h.id && s.id === h.id && (s.contract ?? contrato) === contrato) || (!!h.stx && !!s.stx && s.stx.toLowerCase() === h.stx));
  const mover = (lista: SelloDeLaNoche[]): SelloDeLaNoche[] => lista.filter((s) => !nombrada(s));
  const nuevas = [...n.escondidos, ...n.fuera, ...n.sinSortear, ...n.sinSaber].filter(nombrada);
  return {
    ...n,
    enElEvento: [...n.enElEvento, ...nuevas].sort(porHora),
    escondidos: mover(n.escondidos),
    fuera: mover(n.fuera),
    sinSortear: mover(n.sinSortear),
    sinSaber: mover(n.sinSaber),
  };
}

/** Todos los sellos de la cuenta en la noche, en el evento o no. */
export const sellosDeLaNoche = (n: Noche): SelloDeLaNoche[] =>
  [...n.enElEvento, ...(n.enOtraParte ?? []), ...(n.sinComprobar ?? []), ...(n.noCuadran ?? []), ...n.escondidos, ...n.fuera, ...n.sinSortear, ...n.sinSaber].sort(porHora);

/** Quién entró y quién salió de una tanda a la siguiente, nombre por nombre (una línea repetida cuenta cada vez). */
export function cambiosEntreTandas(antes: readonly string[], ahora: readonly string[]): { entraron: string[]; salieron: string[] } {
  const quedan = new Map<string, number>();
  for (const n of antes) quedan.set(n, (quedan.get(n) ?? 0) + 1);
  const entraron: string[] = [];
  for (const n of ahora) {
    const k = quedan.get(n) ?? 0;
    if (k > 0) quedan.set(n, k - 1);
    else entraron.push(n);
  }
  const salieron: string[] = [];
  for (const n of antes) {
    const k = quedan.get(n) ?? 0;
    if (k > 0) {
      salieron.push(n);
      quedan.set(n, k - 1);
    }
  }
  return { entraron, salieron };
}

/**
 * Las tandas hermanas que de verdad viajan en cada enlace. Una noche de más de `NOCHE_MAX_TANDAS` no entra: Comprobar
 * la descartaría sin decir nada y trataría el sorteo como suelto. Se saca antes y se avisa (`largas`).
 */
export function nochesQueEntran(noches: readonly (TandasDeLaNoche | null)[]): { noches: (TandasDeLaNoche | null)[]; largas: boolean } {
  let largas = false;
  const out = noches.map((n) => {
    if (n && n.t.length > NOCHE_MAX_TANDAS) {
      largas = true;
      return null;
    }
    return n;
  });
  return { noches: out, largas };
}

/**
 * Las palabras de un veredicto, que un nombre no puede traer: se leería como lo que dijo la página. Lo que va antes de la palabra se
 * junta y se vuelve a poner, sin mirar hacia atrás: antes de Safari 16.4 eso es un error de sintaxis y la noche no abría.
 */
const PALABRAS_DEL_VEREDICTO = /(^|[^\p{L}\p{N}])(?:cuadran?|verificad[oa]s?|comprobad[oa]s?|verified|adds? up|checks? out)(?![\p{L}\p{N}])/giu;
/** Lo que queda suelto cuando se saca una palabra: "Sorteos verificados: Nodo Cero" no deja un ":" en el medio. */
const PUNTUACION = new Set([...":,.!¡?¿-"]);
/**
 * Los signos de visto, de cruz y de "todo bien" (con su variante de emoji): se leen como el veredicto. Los demás emojis
 * de un nombre quedan.
 */
const SIGNOS = /[\u2713\u2714\u2705\u2611\u2612\u2717\u2718\u274c\u274e\u2716\u{1F197}\u{1F44D}\u{1F7E2}\u{1F7E9}][\ufe0e\ufe0f\u{1F3FB}-\u{1F3FF}]?/gu;

/**
 * El nombre del evento, tal como se muestra: lo escribe quien arma el enlace y nadie lo atestigua. Sin signos de visto
 * o de cruz y sin las palabras del veredicto, así un nombre como "Todo cuadra" no se lee como la página. Lo demás
 * queda tal cual: un nombre sin esas palabras ni esos signos no se toca.
 */
export function limpiarNombreDelEvento(titulo: string): string {
  const sinSignos = titulo.replace(SIGNOS, " ").replace(PALABRAS_DEL_VEREDICTO, "$1 ");
  if (sinSignos === titulo) return titulo.trim();
  // Se sacó algo: lo que quedó suelto alrededor se limpia. Sin expresiones que vuelvan atrás sobre un texto que llega
  // de un enlace: se parte en palabras y se recorta a mano.
  const palabras = sinSignos.split(/\s/).filter((w) => w !== "" && ![...w].every((c) => PUNTUACION.has(c)));
  const s = palabras.join(" ");
  let a = 0;
  let b = s.length;
  while (a < b && PUNTUACION.has(s[a] as string)) a++;
  while (b > a && PUNTUACION.has(s[b - 1] as string)) b--;
  return s.slice(a, b).trim();
}
