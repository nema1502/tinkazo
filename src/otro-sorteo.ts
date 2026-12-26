import { type Lang, textos } from "./idioma";
import { isSecretSanta } from "./modos/amigo";
import { PROOF_VERSION, type Proof, proofUrl } from "./protocol/proof";
import type { ChainRaffle } from "./stellar/seals";
import { premiosEnElOrdenQueSalen } from "./ui/orden-de-premios";

/**
 * Lo que se dice de otro sorteo que se hizo con la misma lista: el premio, cuántos ganaban, cuándo fue, y un botón para verlo. Quien
 * organiza una clase o un equipo sortea seguido con la misma gente, y sin esto los dos comprobantes parecían un intento de quedarse
 * con el resultado que conviene. El aviso está siempre, con cualquier premio: quien hace trampa también lo cambiaría.
 *
 * Dos cuidados. De un Amigo secreto no se ofrece el comprobante: es el reparto entero, y quien tiene el enlace de otro sorteo del mismo
 * grupo sabría quién le regala a quién. Y de uno que selló otra cuenta no se copia el premio ni se ofrece su comprobante: la lista viaja
 * en el enlace, cualquiera la puede sellar con el texto que quiera, y ese texto quedaría adentro del cartel de Tinkazo.
 */

/** El texto que se sella cuando no se escribe premio (entre comillas: así entra en los textos de la página). */
const META_POR_DEFECTO = "defaultMeta";
/** Un sello sin sortear puede ser un sorteo en curso: recién después de este rato se ofrece mirarlo, así nadie adelanta quién gana. */
const YA_DEBIA_SALIR_S = 3600;

export type Otro = Pick<ChainRaffle, "id" | "contract" | "prize" | "count" | "numWinners" | "round" | "sealedAt" | "drawn">;

/** El reparto de un Amigo secreto: lo dice lo sellado, no el enlace. */
const esAmigo = (x: Pick<Otro, "prize" | "count" | "numWinners">): boolean => isSecretSanta(x.count, x.numWinners, x.prize);

/** «Premio: Termo, para 1 persona, el 24 de diciembre de 2026, 10:32.» Con `ajeno` (lo selló otra cuenta), sin su premio: cuándo y para cuántos. */
export function queSeSorteo(x: Pick<Otro, "prize" | "count" | "numWinners" | "sealedAt" | "drawn">, t: (clave: string) => string, lang: Lang, ajeno = false): string {
  const escrito = (["es", "en"] as const).some((l) => textos(l)[META_POR_DEFECTO] === x.prize) ? "" : x.prize.trim(), varios = x.numWinners > 1;
  const cuando = new Intl.DateTimeFormat(lang === "es" ? "es" : "en-US", { dateStyle: "long", timeStyle: "short" }).format(new Date(x.sealedAt * 1000));
  // Uno que se cerró y no se sorteó no le dio nada a nadie: se dice eso, sin premio ni para cuántos.
  const clave = !x.drawn ? "otroSorteoSinSalir" : esAmigo(x)
    ? "otroSorteoAmigo"
    : ajeno
      ? (varios ? "otroSorteoAjenoVarios" : "otroSorteoAjenoUno")
      : escrito ? (varios ? "otroSorteoVarios" : "otroSorteoUno") : varios ? "otroSorteoSinPremioVarios" : "otroSorteoSinPremio";
  // En una sola pasada: un premio que diga {f} no se vuelve a cambiar. Una hora que ya trae su punto cierra la oración con uno solo.
  return t(clave).replace(/\{(p|n|f)\}/g, (_, k: string) => (k === "p" ? premiosEnElOrdenQueSalen(escrito, lang) : k === "n" ? String(x.numWinners) : cuando)).replace(/\.\.$/, ".");
}

/**
 * El comprobante de ese otro sorteo. Los nombres no están en la cadena, pero la lista es la misma: con la de este comprobante y lo que
 * guardó el sello se arma el suyo, y la página lo comprueba de cero como a cualquiera. `null` si puede estar por salir, si es un Amigo secreto o si lo selló otra cuenta.
 */
export async function enlaceDelOtro(este: Pick<Proof, "names" | "net" | "contract">, x: Otro, ajeno = false, ahora = Date.now() / 1000): Promise<string | null> {
  const contract = x.contract ?? este.contract;
  if (!este.net || !contract || (!x.drawn && ahora - x.sealedAt < YA_DEBIA_SALIR_S)) return null;
  if (ajeno || esAmigo(x)) return null;
  return proofUrl({ v: PROOF_VERSION, names: este.names, round: x.round, ...(x.prize ? { prize: x.prize } : {}), sealedAt: x.sealedAt, net: este.net, contract, id: x.id });
}

/** Hasta dónde se miró, cuando el contrato tiene más sorteos de los que se leen y en los leídos nada se repite. Con `otroMiradosAlgunas`, sin decir que nada se repite. `tope` es el de la lectura (`SCAN_MAX`). */
export const hastaDondeSeMiro = (clave: "otroMirados" | "otroMiradosVarios" | "otroMiradosAlgunas", tope: number, t: (clave: string) => string, lang: Lang): string =>
  t(clave).replace("{n}", tope.toLocaleString(lang === "es" ? "es-BO" : "en-US"));

/**
 * Qué número de sorteo dice ser el propio texto que se cerró con la lista, si dice que no es el primero: `(sorteo 2: el motivo)` o
 * `(draw 2: el motivo)`, como lo escribe `packages/mcp/src/guard.ts` cuando se sortea otra vez para la misma gente. Detrás puede venir
 * cómo se reparten los lugares, también entre paréntesis. Alcanza para no dar el verde entero cuando el otro sorteo no se encuentra: la
 * lista de aquel puede ser otra, haber quedado más atrás de lo que se lee o no estar más en la red.
 */
export function sorteoQueDiceSer(meta: string): number | null {
  if (!meta.endsWith(")")) return null;
  const dice = [...meta.matchAll(/ \((?:sorteo|draw) (\d{1,4}): /g)].map((m) => Number(m[1])).filter((n) => n > 1);
  return dice.at(-1) ?? null;
}

/** El botón que lo abre en otra pestaña: lo que se estaba mirando sigue ahí. La dirección se arma acá, no sale de la página. */
export function botonDelOtro(enlace: string, dice: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = "ghost";
  a.href = enlace;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = dice;
  return a;
}
