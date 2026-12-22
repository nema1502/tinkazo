/**
 * Las tandas hermanas de un comprobante: los otros sellos del mismo evento.
 *
 * Con el contrato de hoy, cada tanda de una noche es un sello aparte de la misma
 * cuenta. Un comprobante suelto no dice nada de los demás, y eso deja abierta la
 * forma más barata de la selección del compromiso: sellar varias listas esa noche y
 * mostrar solo la que conviene. Por eso el comprobante puede traer, aparte, la lista
 * de las tandas de su evento (protocolo §7.4).
 *
 * Va FUERA de lo que se comprueba, como el logo: no entra en la huella, no cambia la
 * ronda ni quién gana, y un comprobante sin ella se verifica igual. Lo escribe quien
 * arma el enlace, así que la página no le cree: busca en la red los sellos de esa
 * cuenta en las 12 horas de la noche y cuenta solo los que de verdad son suyos.
 */

/** Una tanda hermana: su número de sorteo en el contrato del comprobante, el hash de la transacción de su sello, o los dos. */
export interface TandaHermana {
  id?: string;
  stx?: string;
}

/** Las tandas del evento, en el orden en que se sellaron. Incluye la del propio comprobante. */
export interface TandasDeLaNoche {
  t: TandaHermana[];
}

/**
 * Más tandas que esto no tiene ningún evento: el tope de una noche son 8 con la llave, y un evento armado a mano en
 * Mis sorteos rara vez pasa de unas decenas. Un enlace con más lo armó alguien a mano y no se lee.
 */
export const NOCHE_MAX_TANDAS = 50;

const ES_NUMERO = /^\d{1,20}$/;
const ES_HASH = /^[0-9a-fA-F]{64}$/;

/** Una tanda bien formada, o `null` si no trae ni un número ni un hash de transacción que sirvan. */
function tandaValida(x: unknown): TandaHermana | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const { id, stx } = x as { id?: unknown; stx?: unknown };
  const n = typeof id === "string" && ES_NUMERO.test(id) ? id : null;
  const h = typeof stx === "string" && ES_HASH.test(stx) ? stx.toLowerCase() : null;
  if (!n && !h) return null;
  return { ...(n ? { id: n } : {}), ...(h ? { stx: h } : {}) };
}

/**
 * Las tandas que trae un enlace, limpias: solo números de sorteo y hashes bien formados, sin repetidas (el mismo número
 * y el mismo hash de transacción). `null` si no queda una noche (menos de dos tandas) o si trae más de
 * `NOCHE_MAX_TANDAS`. El tope se mira dos veces: antes de quitar las repetidas, con el doble de entradas (así no se
 * recorre una lista enorme), y después, con las que quedan. Nunca lanza.
 */
export function nocheValida(x: unknown): TandasDeLaNoche | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const t = (x as { t?: unknown }).t;
  if (!Array.isArray(t) || t.length > NOCHE_MAX_TANDAS * 2) return null;
  const vistas = new Set<string>();
  const out: TandaHermana[] = [];
  for (const crudo of t) {
    const tanda = tandaValida(crudo);
    if (!tanda) continue;
    const clave = `${tanda.id ?? ""}:${tanda.stx ?? ""}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    out.push(tanda);
  }
  if (out.length < 2 || out.length > NOCHE_MAX_TANDAS) return null;
  return { t: out };
}

/**
 * Un sorteo del mismo evento que va en otra parte del enlace (un evento largo se parte en varios enlaces): su contrato
 * y su número, el hash de la transacción de su sello, o todo. Lo lleva el enlace de evento (`otras`), fuera de lo que
 * se comprueba, para que cada parte no marque como escondidos los sorteos de las otras.
 */
export interface SorteoDeOtraParte {
  contract?: string;
  id?: string;
  stx?: string;
}

/** Más sorteos en las otras partes que esto no tiene un evento armado en Mis sorteos: un enlace con más no se lee. */
export const OTRAS_PARTES_MAX = 200;

const ES_CONTRATO = /^C[A-Z2-7]{55}$/;

/**
 * Los sorteos de las otras partes que trae un enlace de evento, limpios: un número de sorteo va solo con su contrato,
 * y un hash de transacción va solo. Sin repetidos. `null` si no queda ninguno o si trae más de `OTRAS_PARTES_MAX`.
 * Nunca lanza.
 */
export function otrasPartesValidas(x: unknown): SorteoDeOtraParte[] | null {
  if (!Array.isArray(x) || x.length > OTRAS_PARTES_MAX) return null;
  const vistas = new Set<string>();
  const out: SorteoDeOtraParte[] = [];
  for (const crudo of x) {
    if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) continue;
    const { contract, id, stx } = crudo as { contract?: unknown; id?: unknown; stx?: unknown };
    const c = typeof contract === "string" && ES_CONTRATO.test(contract) ? contract : null;
    const n = c && typeof id === "string" && ES_NUMERO.test(id) ? id : null;
    const h = typeof stx === "string" && ES_HASH.test(stx) ? stx.toLowerCase() : null;
    if (!n && !h) continue;
    const s: SorteoDeOtraParte = { ...(n && c ? { contract: c, id: n } : {}), ...(h ? { stx: h } : {}) };
    const clave = `${s.contract ?? ""}:${s.id ?? ""}:${s.stx ?? ""}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    out.push(s);
  }
  return out.length ? out : null;
}

/** El mismo objeto con `noche` limpia, o sin ella si no queda una noche. Todo lo demás va tal cual. */
export function conNocheValida<T extends { noche?: unknown }>(x: T): T {
  const { noche, ...resto } = x;
  const n = noche === undefined ? null : nocheValida(noche);
  return (n ? { ...resto, noche: n } : resto) as unknown as T;
}
