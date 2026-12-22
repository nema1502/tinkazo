import type { SorteoDeOtraParte, TandaHermana, TandasDeLaNoche } from "./noche";
import { conCamposValidos, conNocheSegun, decodeFragment, encodeFragment, proofUrl, type Proof } from "./proof";

/**
 * El enlace de evento: varios sorteos del mismo evento, en uno o varios enlaces.
 *
 * Es el mismo formato que el comprobante (`proof.ts`): después del `#` va `z` o
 * `r` y el JSON en base64url. Tampoco pasa por ningún servidor, y los nombres
 * quedan en el navegador de quien lo abre. Cada sorteo es su comprobante, más
 * quiénes ganaron por nombre: sin eso la página no puede rehacer la selección.
 *
 * El tamaño crece con las personas de cada sorteo, no con la cantidad de
 * sorteos. Por eso no se corta por cantidad: el evento se reparte en enlaces que
 * no pasan `EVENTO_PRESUPUESTO_CARACTERES`, en orden de fecha. Ningún sorteo queda
 * afuera; uno solo que pesa más que el presupuesto va en un enlace propio.
 */

/** Versión del paquete. Sube si cambia la forma, no si cambia el contenido. */
export const EVENTO_VERSION = 1;

/**
 * Tamaño que se busca para cada enlace, en caracteres. Con 200 personas por
 * sorteo caben unos cuatro en uno. Más largo, algunos chats cortan el texto al
 * pegarlo; por eso el evento se parte antes de llegar ahí.
 */
export const EVENTO_PRESUPUESTO_CARACTERES = 8_000;

/** Un sorteo del evento: su comprobante y los ganadores por nombre, en el orden en que salieron. */
export interface SorteoDelEvento extends Proof {
  ganadores: string[];
}

export interface Evento {
  v: typeof EVENTO_VERSION;
  kind: "evento";
  /** El nombre del evento, con su fecha. Si hay varias partes, dice cuál es. */
  titulo: string;
  sorteos: SorteoDelEvento[];
  /**
   * Si el evento va en varias partes, los sorteos anclados de las otras (`otrasPartesDe`), fuera de lo que se
   * comprueba: la página no los marca como escondidos de esa noche, y dice que van en otra parte.
   */
  otras?: SorteoDeOtraParte[];
}

/** Serializa un grupo de sorteos al texto que va después del `#`. */
export async function encodeEvento(titulo: string, sorteos: SorteoDelEvento[], otras: readonly SorteoDeOtraParte[] = []): Promise<string> {
  // Los hashes de transacción de cada comprobante (`stx`, `dtx`) viajan con él, si están bien formados,
  // y también la marca `sinSello` de cada uno: el evento dice cuáles se hicieron sin sello. Las otras partes las arma la
  // herramienta (`otrasPartesDe`), solo con la noche a la vista: se leen limpias al abrir el enlace.
  const evento: Evento = { v: EVENTO_VERSION, kind: "evento", titulo, sorteos: sorteos.map((s) => conCamposValidos(s)), ...(otras.length ? { otras: [...otras] } : {}) };
  return encodeFragment(evento);
}

/**
 * Parte los sorteos, en el orden que llegan (por fecha), en grupos cuyo enlace
 * no pasa el presupuesto. Un sorteo que no entra solo queda en un grupo propio.
 * El presupuesto no cuenta el sufijo de parte del título: es un margen.
 */
export async function partirEvento(
  titulo: string,
  sorteos: SorteoDelEvento[],
  presupuesto = EVENTO_PRESUPUESTO_CARACTERES,
): Promise<SorteoDelEvento[][]> {
  const partes: SorteoDelEvento[][] = [];
  let actual: SorteoDelEvento[] = [];
  for (const s of sorteos) {
    const prueba = [...actual, s];
    if (actual.length && (await encodeEvento(titulo, prueba)).length > presupuesto) {
      partes.push(actual);
      actual = [s];
    } else {
      actual = prueba;
    }
  }
  if (actual.length) partes.push(actual);
  return partes;
}

/**
 * Lee un enlace de evento. Lanza `evento-version` si es de otra versión y
 * `evento-malformed` si no tiene la forma de un evento. `laNoche`: la noche a la vista está prendida. Con ella, las
 * tandas hermanas de cada sorteo (`noche`) y los sorteos de las otras partes (`otras`) se leen limpios. Sin ella se
 * ignoran: no se guardan ni se pasan a otro enlace, y el código que los limpia no baja.
 */
export async function decodeEvento(fragment: string, laNoche = false): Promise<Evento> {
  const raw = (await decodeFragment(fragment)) as Partial<Evento> | null;
  if (!raw || typeof raw !== "object" || raw.kind !== "evento") throw new Error("evento-malformed");
  if (raw.v !== EVENTO_VERSION) throw new Error("evento-version");
  if (typeof raw.titulo !== "string" || !Array.isArray(raw.sorteos)) throw new Error("evento-malformed");
  for (const s of raw.sorteos as Partial<SorteoDelEvento>[]) {
    const bien =
      !!s &&
      Array.isArray(s.names) &&
      s.names.every((n) => typeof n === "string") &&
      typeof s.round === "number" &&
      Array.isArray(s.ganadores) &&
      s.ganadores.every((n) => typeof n === "string");
    if (!bien) throw new Error("evento-malformed");
  }
  // Lo que no es un hash de transacción no pasa, ni una marca que no sea `true`: el enlace trae lo que quiso quien lo armó.
  // Lo mismo con los sorteos de las otras partes y las tandas hermanas: lo que no tiene la forma se descarta, y sin la
  // noche a la vista se ignoran.
  const { otras, ...resto } = raw as Evento;
  // Si el código de la noche no baja, el evento sigue siendo válido: se lee como sin la bandera, sin `otras`.
  const deOtras = laNoche ? ((await import("./noche").catch(() => null))?.otrasPartesValidas(otras) ?? null) : null;
  const sorteos = await Promise.all(resto.sorteos.map((s) => conNocheSegun(conCamposValidos(s), laNoche)));
  return { ...resto, sorteos, ...(deOtras ? { otras: deOtras } : {}) };
}

/** Enlace completo a la página de evento, para un grupo de sorteos. `otras`: los sorteos de las otras partes. */
export async function eventoUrl(titulo: string, sorteos: SorteoDelEvento[], base = location.origin, otras: readonly SorteoDeOtraParte[] = []): Promise<string> {
  return `${base}/evento.html#${await encodeEvento(titulo, sorteos, otras)}`;
}

/**
 * Para cada parte de un evento, los sorteos anclados de las demás: por su contrato y su número, y por el hash de su
 * sello si lo tiene. Con una sola parte, nada. Así la página de una parte sabe que esos sorteos de la misma noche
 * no están escondidos, sino en otro enlace del mismo evento. Los pone la herramienta solo con la noche completa a la
 * vista (`?noche=1`, `paqueteDeEvento` en `ui/compartir.ts`).
 */
export function otrasPartesDe(partes: readonly (readonly SorteoDelEvento[])[]): SorteoDeOtraParte[][] {
  if (partes.length < 2) return partes.map(() => []);
  const dePartes = partes.map((p) =>
    p.flatMap((s): SorteoDeOtraParte[] => {
      const numero = s.contract && s.id ? { contract: s.contract, id: s.id } : {};
      const sello = s.stx ? { stx: s.stx } : {};
      return "id" in numero || "stx" in sello ? [{ ...numero, ...sello }] : [];
    }),
  );
  return dePartes.map((_, i) => dePartes.flatMap((p, j) => (j === i ? [] : p)));
}

/**
 * Los enlaces del evento, uno por parte. Con más de una, el título de cada uno
 * dice cuál es (`parteDe` pone el texto, en el idioma de quien comparte).
 */
export async function eventosUrls(
  titulo: string,
  sorteos: SorteoDelEvento[],
  parteDe: (i: number, n: number) => string = (i, n) => `: parte ${i} de ${n}`,
  base = location.origin,
): Promise<string[]> {
  const partes = await partirEvento(titulo, sorteos);
  return Promise.all(
    partes.map((parte, i) => eventoUrl(partes.length > 1 ? `${titulo}${parteDe(i + 1, partes.length)}` : titulo, parte, base)),
  );
}

/** El comprobante de un sorteo, sin los ganadores: es lo que lee `verificar.html`. */
export function comprobanteDe(s: SorteoDelEvento): Proof {
  const { ganadores: _ganadores, ...comprobante } = s;
  return comprobante;
}

/** El enlace a `verificar.html` con el comprobante de un sorteo del evento, para la comprobación en la cadena. */
export function verificarUrlDe(s: SorteoDelEvento, base = location.origin): Promise<string> {
  return proofUrl(comprobanteDe(s), base);
}

/**
 * Las tandas hermanas de cada sorteo del evento (`noche.ts`): los otros sorteos anclados en el mismo contrato, con
 * el propio, en el orden en que se sellaron. Un sorteo sin anclar, o solo en su contrato, no tiene noche (`null`).
 * No dice que sean de la misma cuenta: un evento puede traer sorteos de varias cuentas en el mismo contrato, y eso lo
 * mira la página de verificación en la red, que cuenta solo los de la cuenta del comprobante.
 *
 * `otras`: los sorteos anclados de las otras partes del evento (`otrasPartesDe`). Cuentan como hermanos del mismo
 * contrato, detrás de los de esta parte (su hora no se sabe, y Comprobar los ordena por la del sello), para que cada
 * comprobante de una parte cuente la noche entera del evento. Uno que solo trae el hash de su sello no entra: sin
 * contrato no se sabe de qué grupo es.
 */
export function nochesDelEvento(sorteos: readonly SorteoDelEvento[], otras: readonly SorteoDeOtraParte[] = []): (TandasDeLaNoche | null)[] {
  const grupos = new Map<string, { s: SorteoDelEvento; i: number }[]>();
  sorteos.forEach((s, i) => {
    if (!s.net || !s.contract || !s.id) return;
    const clave = `${s.net}:${s.contract}`;
    const g = grupos.get(clave) ?? [];
    g.push({ s, i });
    grupos.set(clave, g);
  });
  const out: (TandasDeLaNoche | null)[] = sorteos.map(() => null);
  for (const g of grupos.values()) {
    const ordenados = [...g].sort((a, b) => (a.s.sealedAt ?? Infinity) - (b.s.sealedAt ?? Infinity) || a.i - b.i);
    const t: TandaHermana[] = ordenados.map(({ s }) => ({ id: s.id as string, ...(s.stx ? { stx: s.stx } : {}) }));
    const contrato = g[0]?.s.contract;
    for (const o of otras) {
      if (!o.id || o.contract !== contrato || t.some((h) => h.id === o.id)) continue;
      t.push({ id: o.id, ...(o.stx ? { stx: o.stx } : {}) });
    }
    if (t.length < 2) continue;
    for (const { i } of g) out[i] = { t };
  }
  return out;
}

/** El enlace a `verificar.html` de un sorteo del evento, con sus tandas hermanas si las tiene. */
export function verificarUrlConNoche(s: SorteoDelEvento, noche: TandasDeLaNoche | null, base = location.origin): Promise<string> {
  // Las tandas que el sorteo traiga dentro del enlace del evento no pasan: las calcula la página, o no van.
  const { noche: _propia, ...comprobante } = comprobanteDe(s);
  return proofUrl({ ...comprobante, ...(noche ? { noche } : {}) }, base);
}
