import { bytesToHex } from "@noble/hashes/utils.js";
import { checkBases, checkList, paperProblems, type NumberReport } from "../protocol/v3/auditoria-del-libro";
import { eventId } from "../protocol/v3/direccion";
import { ORDER_LABELS, bookId, readMeta, recipeProblems, seriesName, type RecipeProblem } from "../protocol/v3/libro";
import { programHash } from "../protocol/v3/lista";
import type { Recibo } from "./recibo";
import { Rehacer } from "./rehacer";
import type { Color, Parte, Revision, Testigos } from "./tipos";

/**
 * Si un comprobante es el de un número del libro (docs/libro-numerado.md §8, "El comprobante de un número"). Hace falta cuando la red ya
 * borró ese número.
 *
 * `revisarRecibo` no conoce las series: uno verde puede ser de otro número, de otra serie o de otra cuenta, y uno del número correcto
 * puede venir de una apertura que admitía 64 tandas. Acá se compara con la cuenta y la serie que se publicaron, y con la receta.
 *
 * **Lo que solo dice el comprobante no decide nada.** Quien organiza puede firmar hoy una apertura con la fecha y la anulación que le
 * convienen: la red la rechaza, y el comprobante la muestra igual. Por eso cada parte cuenta solo si la confirma alguien de afuera, el
 * historial o un aviso de la red. Quién confirma cada campo está en la tabla de §8.
 */
export interface ComprobanteDelNumero {
  readonly recibo: Recibo;
  readonly testigos: Omit<Testigos, "firmaVale">;
  /** Lo que dio `revisarRecibo` o `revisarConFirmas` con ese mismo recibo y esos mismos testigos. */
  readonly revision: Revision;
  /** La red, el contrato, la cuenta y la serie que se publicaron antes del número 1. Nunca los que diga el comprobante. */
  readonly red: string;
  readonly contrato: string;
  readonly cuenta: string;
  readonly serie: string;
  readonly numero: number;
  /** Las bases publicadas de ese número, si se tienen. Sin ellas dice `not-compared`: no sabe si se publicaron. */
  readonly bases?: string | Uint8Array | undefined;
}

export interface RevisionDelNumero {
  /**
   * Nunca mejor que el del comprobante. Rojo si es de otro evento o si las bases no son las que se sellaron, y amarillo como poco si no
   * se pudo saber si es de ese número, si se apartó de la receta, si no se la pudo mirar entera o si las bases selladas no se leen.
   */
  readonly color: Color;
  /**
   * Si es el comprobante de ese número. Falso si él mismo dice que es de otro. Null si no se sabe: no trae con qué leer la apertura, o
   * nadie de afuera confirma que haya entrado a la red. Entonces tampoco se dice nada de lo que sigue.
   */
  readonly esEse: boolean | null;
  /**
   * En qué se apartó de §6, según las transacciones que alguien de afuera confirma. Trae también lo que la auditoría de la red no ve:
   * las etiquetas, y si se selló después de abrir.
   */
  readonly receta: readonly (RecipeProblem | "nothing-sealed" | "not-the-labels-of-the-book" | "sealed-after-opening")[];
  /**
   * Falso si no se pudo mirar toda la receta: el comprobante es rojo, no trae el cierre, no se pudo rehacer hasta el final, o nadie de
   * afuera confirma alguna de sus transacciones. `receta` dice entonces lo que se vio en él, y puede faltar algo, como unas ausencias.
   */
  readonly recetaEntera: boolean;
  readonly bases: NumberReport["bases"];
  /**
   * A cuáles anuló y corrigió, con las bases o sin ellas. Null si no se sabe que sea de ese número, si `revision` es roja o si su texto
   * no es el del libro. Si esas notas cuentan depende de los números del medio: hace falta el `abierto` de cada uno (§7).
   */
  readonly anuncia: ReturnType<typeof readMeta>;
  /**
   * A qué hora se abrió, en segundos, confirmada por alguien de afuera. Null si no se sabe que sea de ese número o si `revision` es
   * roja: con un null no se puede decir que una nota cuente ni que no. La hora de `revision.evento` puede ser solo la que trae el recibo.
   */
  readonly abierto: bigint | null;
}

const GRAVEDAD: readonly Color[] = ["verde", "amarillo", "rojo"];
const elPeor = (...colores: readonly Color[]): Color => GRAVEDAD[Math.max(...colores.map((c) => GRAVEDAD.indexOf(c)))] as Color;

export function comprobanteDelNumero({ recibo, testigos, revision, red, contrato, cuenta, serie, numero, bases }: ComprobanteDelNumero): RevisionDelNumero {
  const esperado = bookId(cuenta, serie, numero);
  const nada = { receta: [], recetaEntera: false, bases: "not-compared", anuncia: null, abierto: null } as const;
  // El número del evento no dice en qué red ni en qué contrato: el mismo se puede ensayar en la red de prueba hasta que guste.
  if (recibo.red !== red || recibo.contrato !== contrato) return { ...nada, color: "rojo", esEse: false };
  // La cuenta y la clave las dice el recibo. Si no dan ese número, no hace falta leer nada más.
  if (eventId(recibo.organiza, recibo.clave, true) !== esperado) return { ...nada, color: "rojo", esEse: false };

  // Los argumentos, leídos de sus transacciones. Las firmas ya las miró la revisión, y acá no cambian nada.
  const oficial = testigos.oficiales.find((c) => c.red === recibo.red && c.contrato === recibo.contrato);
  const rehecho = oficial && new Rehacer(recibo, oficial, { ...testigos, firmaVale: () => undefined }, { problemas: [], faltas: [], deMas: [] }).todo();
  const abrio = rehecho?.red.published[0];
  if (!rehecho || abrio?.name !== "opened") return { ...nada, color: elPeor(revision.color, "amarillo"), esEse: null };
  if (rehecho.numero !== esperado) return { ...nada, color: "rojo", esEse: false };

  // Lo que nadie de afuera confirma lo pudo escribir hoy quien lo entrega, con la fecha que quiso. Sin la apertura no queda nada que mirar.
  const sinConfirmar = revision.faltas.filter((f) => f.tipo === "sin-historial" || f.tipo === "por-dentro");
  const confirmada = (parte: Parte): boolean => !sinConfirmar.some((f) => f.parte === parte);
  if (!confirmada("apertura")) return { ...nada, color: elPeor(revision.color, "amarillo"), esEse: null };

  const { data } = abrio;
  // La tanda que se selló al abrir entró con la apertura. Una aparte tiene su propia transacción.
  const [primera] = rehecho.red.batches;
  const tanda = rehecho.apertura.first || confirmada(1) ? primera : undefined;
  const papeles = { lines: recibo.lista, ...(bases === undefined ? {} : { bases }) };
  const publicadas = checkBases(papeles, "not-compared", data.terms, seriesName(serie), numero);
  const { lines } = checkList(papeles, "not-compared", tanda ? { hash: bytesToHex(tanda.commitment), count: tanda.count } : null);
  const anuncia = readMeta(data.meta, serie, numero);
  const receta: RevisionDelNumero["receta"][number][] = recipeProblems({
    openedAt: data.opened_at,
    notBefore: data.not_before,
    endsAt: data.ends_at,
    tailDays: data.tail_days,
    validUntil: data.valid_until,
    flags: data.flags,
    maxBatches: data.max_batches,
    devices: data.devices,
    listLock: data.list_lock,
    first: tanda ?? null,
  });
  const cierre = rehecho.red.published.find((p) => p.name === "closed");
  if (cierre?.name === "closed" && confirmada("cierre") && cierre.data.absent.length > 0) receta.push("absences");
  receta.push(...paperProblems({ meta: data.meta, announced: anuncia, bases: publicadas.bases, count: tanda?.count ?? null, lines }));
  if (tanda && tanda.program !== bytesToHex(programHash(ORDER_LABELS))) receta.push("not-the-labels-of-the-book");
  // Si la apertura no selló, lo dicen sus argumentos. Que después no selló nadie, solo el cierre: cuenta todas las tandas, también las
  // que el comprobante calla. Pero lo cuenta el contrato, y uno que se firmó y no se mandó no lo miró nadie.
  const roja = revision.color === "rojo";
  const recetaEntera = rehecho.entero && rehecho.cerrado !== null && !roja && sinConfirmar.length === 0;
  if (!rehecho.apertura.first && tanda) receta.push("sealed-after-opening");
  else if (!tanda && recetaEntera) receta.push("nothing-sealed");

  const otras = publicadas.state === "not-the-sealed-ones" || publicadas.state === "of-another-number";
  const dudoso = receta.length > 0 || !recetaEntera || publicadas.state === "unreadable";
  return { color: elPeor(revision.color, otras ? "rojo" : dudoso ? "amarillo" : "verde"), esEse: true, receta, recetaEntera, bases: publicadas.state, ...(roja ? { anuncia: null, abierto: null } : { anuncia, abierto: rehecho.abierto }) };
}
