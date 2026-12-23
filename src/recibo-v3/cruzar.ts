import { bytesToHex } from "@noble/hashes/utils.js";
import { readRoundTime, roundTimeOf } from "../protocol/v3/ronda";
import type { AvisoV3 } from "../stellar/v3/avisos";
import type { LecturaDeEvento } from "../stellar/v3/lecturas";
import type { Recibo } from "./recibo";
import { problema, type Anotado, type ParteLeida, type Rehecho } from "./rehacer";
import { leerSobre } from "./sobres";
import type { Aviso, ContratoOficialV3, Parte, TransaccionVista } from "./tipos";

/**
 * Cruza el evento rehecho con lo que la red todavía tiene: los avisos y el estado (docs/protocolo-v3.md §13.2, pasos 9 y 10).
 *
 * Primero se mira de qué apertura habla cada cosa: la misma clave se puede volver a abrir cuando el evento venció, y lo de otra
 * apertura no se compara. Lo que la red no dijo es desconocido, y no contradice a nadie.
 */

type Campos = { readonly [campo: string]: unknown };

const escrito = (x: unknown): string => JSON.stringify(x, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v));
/** El valor en una sola forma: los campos de un objeto pueden venir en otro orden. */
const parejo = (x: unknown): unknown =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)) : x;
/** El primer campo que no coincide, o `null`. */
const queNoCoincide = (esperado: Campos, leido: Campos): string | null =>
  Object.keys(esperado).find((c) => leido[c] !== undefined && escrito(parejo(leido[c])) !== escrito(parejo(esperado[c]))) ?? null;

const parteDe = (x: AvisoV3): Parte => (x.name === "opened" ? "apertura" : x.name === "closed" ? "cierre" : (x.batch ?? null));
const claveDe = (x: AvisoV3): string => `${x.name} ${x.name === "sealed" || x.name === "drawn" ? (x.batch ?? "") : ""}`;

/** Lo que publicó el contrato en cada llamada, como lo rehace la referencia. Lo que dio cada número se arma acá. */
function publicado(r: Rehecho): Map<string, Campos> {
  const m = new Map<string, Campos>();
  for (const p of r.red.published) m.set(`${p.name} ${p.topics.batch ?? ""}`, { ...p.topics, ...p.data });
  for (const b of r.red.batches) {
    if (!b.selected) continue;
    const signature = r.firmas.find((f) => f.tanda === b.batch)?.firma;
    m.set(`drawn ${b.batch}`, { round: b.round, signature, randomness: r.semillas.get(b.batch), selected: b.selected });
  }
  return m;
}

export interface LoQueSeCruzo {
  /** El número de sala que prueba algo de afuera del recibo, o los bytes del recibo atados por su hash. */
  readonly sala: bigint | null;
  /** La red dice que el evento sigue abierto, con las mismas tandas que el recibo. */
  readonly sigueAbierto: boolean;
  /** Las partes que confirma un aviso de la red. */
  readonly confirmadas: ReadonlySet<Parte>;
  /** La red tiene otra apertura con el mismo número de evento. */
  readonly otraApertura: boolean;
}

interface LoDeAfuera {
  readonly avisos: readonly AvisoV3[];
  readonly estado: LecturaDeEvento | null;
  readonly recibo: Pick<Recibo, "sala" | "lista" | "tandas" | "cierre">;
  /** Las transacciones del historial que cerraron este número, en esta apertura o en otra. */
  readonly cierres: readonly CierreVisto[];
}

/** Una transacción que cerró un evento: a qué hora se había abierto, con cuántas tandas cerró y cuándo. */
export interface CierreVisto {
  readonly abierto: bigint;
  readonly tandas: number;
  readonly hora: bigint;
}

/** Lo que cerró esa transacción, o `null` si no cerró este número. Lo dice su sobre, atado por su hash. */
export function cierreDe(hash: string, { salioBien, sobre, hora }: TransaccionVista, numero: string, { frase, contrato }: Pick<ContratoOficialV3, "frase" | "contrato">): CierreVisto | null {
  const leido = salioBien && sobre !== undefined ? leerSobre(sobre, frase, contrato) : null;
  if (leido?.llamada?.metodo !== "close" || !leido.hashes.includes(hash)) return null;
  const { id, openedAt, batches } = leido.llamada.args;
  return id === numero ? { abierto: openedAt, tandas: batches, hora } : null;
}

/** ¿Es la llamada que abrió este evento, o una que selló una de sus tandas? Lo dice su sobre, atado por su hash. */
export function esDelEvento(hash: string, { salioBien, sobre }: TransaccionVista, numero: string, { frase, contrato }: Pick<ContratoOficialV3, "frase" | "contrato">): boolean {
  const leido = salioBien && sobre !== undefined ? leerSobre(sobre, frase, contrato) : null;
  if (!leido?.hashes.includes(hash)) return false;
  return leido.llamada?.metodo === "open" || (leido.llamada?.metodo === "seal" && leido.llamada.args.id === numero);
}

/**
 * Los cierres de este número en todo el historial que llegó. No alcanza con que el historial tenga la transacción que trae el recibo:
 * puede ser otra cosa que salió bien, con unos bytes que nada ata.
 */
export const cierresDe = (numero: string, historial: ReadonlyMap<string, TransaccionVista> | undefined, oficial: ContratoOficialV3): CierreVisto[] =>
  [...(historial ?? [])].flatMap(([hash, vista]) => cierreDe(hash, vista, numero, oficial) ?? []);

/** Lo que vive un evento como poco después de su plazo y de su último número, en segundos (docs/protocolo-v3.md §5.4). */
const UN_DIA = 86_400n;

/** Desde cuándo y hasta cuándo vivió una apertura, como poco. Hasta que no vence, su número no se puede volver a abrir (§5.5). */
export interface Vida {
  readonly abierto: bigint;
  readonly hasta: bigint;
}

const laMasTarde = (horas: readonly (bigint | undefined)[]): bigint => horas.reduce<bigint>((a, b) => (b !== undefined && b > a ? b : a), 0n);
/** `plazos` son los que estiran su vida: el del evento y la hora de cada número. `vista`, una hora en que todavía estaba. */
export const vidaDe = (abierto: bigint, plazos: readonly (bigint | undefined)[], vista?: bigint): Vida => ({ abierto, hasta: laMasTarde([laMasTarde([abierto, ...plazos]) + UN_DIA, vista]) });

/** ¿Son dos aperturas del mismo número que no pudieron existir las dos? La segunda se habría abierto con la primera viva. */
export const noConviven = (una: Vida, otra: Vida): boolean => una.abierto !== otra.abierto && una.abierto < otra.hasta && otra.abierto < una.hasta;

/**
 * ¿La red prueba que este número no se abrió a la hora que dice el recibo? Un sello no dice de qué apertura es, así que uno de verdad se
 * puede pegar a una apertura que nunca entró. Correr la hora no alcanza para esconder el evento: el número de cada tanda lleva una firma
 * de verdad, y su hora no se elige. La apertura del recibo tuvo que seguir viva hasta ahí, y la de la red también.
 */
function noSeAbrioAEsaHora(r: Rehecho, { avisos, estado, recibo, cierres }: LoDeAfuera): boolean {
  const suyas = new Set([...r.partes.flatMap((p) => p.hashes), ...recibo.tandas.flatMap((t) => (t.sello ? [t.sello.hash] : []))]);
  const sello = r.partes.filter((p) => p.vista && typeof p.parte === "number").at(-1);
  const suya = vidaDe(r.abierto, [r.apertura.endsAt, ...r.red.batches.map((b) => roundTimeOf(b.round))]);
  const choca = (abierto: bigint | undefined, plazos: readonly (bigint | undefined)[], vista?: bigint): boolean => abierto !== undefined && noConviven(suya, vidaDe(abierto, plazos, vista));
  const naceEl = (ronda: bigint | undefined): bigint | undefined => (ronda === undefined ? undefined : readRoundTime(ronda));
  const e = estado?.evento;
  return (
    avisos.some((x) => {
      if (x.name === "drawn" || x.id !== r.numero) return false;
      const plazo = x.name === "opened" ? x.ends_at : x.name === "sealed" ? naceEl(x.round) : undefined;
      return (suyas.has(x.tx) && x.opened_at !== undefined && x.opened_at !== r.abierto) || choca(x.opened_at, [plazo], x.hora);
    }) ||
    // Si el nodo ya había visto un sello del recibo, la suya seguía viva entonces.
    choca(e?.openedAt, [e?.endsAt, ...(estado?.tandas ?? []).map((t) => naceEl(t.round))], sello?.bloque !== undefined && (estado?.bloque ?? 0) >= sello.bloque ? sello.hora : undefined) ||
    cierres.some((c) => choca(c.abierto, [], c.hora))
  );
}

export function cruzar(r: Rehecho, a: Anotado, afuera: LoDeAfuera): LoQueSeCruzo {
  const { estado, recibo } = afuera;
  const esperado = publicado(r);
  const confirmadas = new Set<Parte>();
  let sala: bigint | null = null;
  let salaMala = false;
  let otraApertura = false;

  const mirarSala = (leida: bigint | undefined, prueba: boolean): void => {
    if (leida === undefined) return;
    if (recibo.sala !== undefined && leida !== recibo.sala) {
      if (!salaMala) problema(a, "sala-distinta", "apertura", { detalle: String(leida) });
      salaMala = true;
    } else if (prueba) sala = leida;
  };

  /** `true` si dice lo mismo que el evento rehecho. Un aviso de algo que no se rehízo no se puede comparar. */
  const coincide = (x: AvisoV3): boolean => {
    const espera = esperado.get(claveDe(x));
    if (espera === undefined) return false;
    const { room: _aparte, ...sinSala } = espera;
    const campo = queNoCoincide(sinSala, x as unknown as Campos);
    if (campo !== null) problema(a, x.name === "drawn" ? "elegidos-distintos" : "avisos-distintos", parteDe(x), { detalle: campo });
    return campo === null;
  };

  /** Un aviso confirma su transacción si trae la hora de su bloque y no le falta ningún campo. */
  const diceTodo = (x: AvisoV3): boolean => {
    const campos = x as unknown as Campos;
    return x.hora !== undefined && Object.keys(esperado.get(claveDe(x)) ?? {}).every((c) => campos[c] !== undefined);
  };

  // Los bytes que trae el recibo son de sus transacciones: tienen que hablar de esta apertura y decir lo mismo.
  for (const p of r.partes) {
    if (p.propios === null) continue;
    const suyos = p.propios.filter((x) => x.id === r.numero);
    const nombre = p.parte === "apertura" ? "opened" : p.parte === "cierre" ? "closed" : "sealed";
    if (!suyos.some((x) => x.name === nombre)) problema(a, "resultado-distinto", p.parte);
    else if (suyos.some((x) => x.name !== "drawn" && x.opened_at !== undefined && x.opened_at !== r.abierto)) problema(a, "otra-apertura", p.parte);
    else {
      for (const x of suyos) {
        if (x.name === "opened") mirarSala(x.room, p.probado);
        coincide(x);
      }
    }
  }

  // Los avisos que la red todavía guarda, si son de esta apertura.
  const deEsta = afuera.avisos.filter((x) => {
    if (x.id !== r.numero) return false;
    // El de un número no dice de qué apertura es. Con otra ronda, es de otra.
    if (x.name === "drawn") return x.batch !== undefined && x.round !== undefined && r.red.batches[x.batch - 1]?.round === x.round;
    if (x.opened_at !== undefined && x.opened_at !== r.abierto) otraApertura = true;
    return x.opened_at === r.abierto;
  });
  // La red dice que la apertura fue a otra hora: no es que se haya vuelto a usar la clave.
  const corrida = noSeAbrioAEsaHora(r, afuera);
  if (corrida && !a.problemas.some((p) => p.tipo === "otra-apertura")) problema(a, "otra-apertura", "apertura");
  for (const x of deEsta) {
    if (x.name === "opened") mirarSala(x.room, true);
    const parte = parteDe(x);
    const suya = x.name === "drawn" ? undefined : parteDelSello(r, parte);
    if (suya && !suya.hashes.includes(x.tx)) problema(a, "avisos-distintos", parte, { detalle: "tx" });
    else if (coincide(x) && x.name !== "drawn" && diceTodo(x)) confirmadas.add(parte);
  }

  // El estado, si es de esta apertura. Lo que se selló no cambia, así que uno viejo tampoco puede decir otra cosa, ni contar de más.
  const e = estado?.evento ?? null;
  if (e?.openedAt !== undefined && e.openedAt !== r.abierto) otraApertura = true;
  const deEstaApertura = estado !== null && e !== null && e.openedAt === r.abierto;
  // Pero puede contar de menos: un nodo atrasado todavía no vio la última tanda, o el cierre. Eso vale solo si se sabe que es de
  // después de la última transacción del recibo.
  const ultimoBloque = r.partes[r.partes.length - 1]?.bloque;
  const alDia = deEstaApertura && ultimoBloque !== undefined && estado.bloque >= ultimoBloque;
  if (deEstaApertura) {
    mirarSala(e.room, true);
    cruzarEstado(r, a, estado);
  }

  // Cuántas tandas hubo y si se cerró (paso 9). Lo dicen el estado y los avisos, y se anota una sola vez. Se compara con lo que trae el
  // recibo y no con lo que se pudo rehacer: un cierre que no existe corta la revisión, y no puede tapar que la noche siguió.
  let sigueAbierto = false;
  const tiene = recibo.tandas.length;
  // El cierre ya pudo decir que son otras.
  const sinDecir = !a.problemas.some((p) => p.tipo === "mas-tandas" || p.tipo === "menos-tandas");
  const elCierre = deEsta.find((x) => x.name === "closed");
  // Cerrado ya no suma tandas: lo que diga entonces es la cuenta entera, venga del nodo que venga.
  const alCerrar = (deEstaApertura && e.closed === true ? e.batches : undefined) ?? (elCierre?.name === "closed" ? elCierre.batches : undefined) ?? afuera.cierres.find((c) => c.abierto === r.abierto)?.tandas ?? null;
  const enLaRed = Math.max(alCerrar ?? 0, deEstaApertura ? (e.batches ?? 0) : 0, ...deEsta.map((x) => (x.name === "sealed" ? (x.batch ?? 0) : 0)));
  const cerrado = elCierre !== undefined || (deEstaApertura && e.closed === true);
  if (sinDecir && enLaRed > tiene) problema(a, "mas-tandas", null, { detalle: String(enLaRed) });
  else if (sinDecir && alCerrar !== null && alCerrar < tiene) problema(a, "menos-tandas", null, { detalle: String(alCerrar) });
  // Si no se llegó al último sello no se sabe en qué bloque entró, ni si el nodo ya lo había visto.
  else if (sinDecir && alDia && r.red.batches.length === tiene && e.batches !== undefined && e.batches < tiene) problema(a, "menos-tandas", null, { detalle: String(e.batches) });
  else if (cerrado && recibo.cierre === null) problema(a, "ya-cerro", "cierre");
  else if (alDia && e.closed === false && r.cerrado !== null) problema(a, "estado-distinto", "cierre", { detalle: "closed" });
  else sigueAbierto = r.entero && alDia && e.closed === false && e.batches === tiene;

  // Si no se llegó al último sello, cuántas líneas tenía lo puede decir la red. Con otra cantidad, la del recibo no es la que se selló.
  if (r.red.batches.length < tiene && !a.problemas.some((p) => p.paso === 4 || p.paso === 9)) {
    const enElEstado = deEstaApertura ? (estado.tandas.find((t) => t.batch === tiene)?.count ?? (e.batches === tiene ? e.count : undefined)) : undefined;
    const selladas = enElEstado ?? deEsta.flatMap((x) => (x.name === "sealed" && x.batch === tiene && x.count !== undefined ? [x.count] : []))[0];
    if (selladas !== undefined && selladas !== recibo.lista.length) problema(a, "lista-cantidad", null, { detalle: String(selladas) });
  }
  return { sala, sigueAbierto, confirmadas, otraApertura: otraApertura && !corrida };
}

/** La transacción de una parte. La tanda 1 puede estar en la de la apertura: si fue aparte y no se pudo leer, no se sabe cuál es. */
const parteDelSello = (r: Rehecho, parte: Parte): ParteLeida | undefined =>
  r.partes.find((p) => p.parte === parte) ?? (parte === 1 && r.apertura.first ? r.partes.find((p) => p.parte === "apertura") : undefined);

const deMenorAMayor = (lineas: Iterable<number>): number[] => [...lineas].sort((x, y) => x - y);

function cruzarEstado(r: Rehecho, a: Anotado, estado: LecturaDeEvento): void {
  const e = estado.evento;
  const abrio = r.red.published[0];
  if (e === null || abrio?.name !== "opened") return;
  const { data } = abrio;
  const deLaApertura = {
    organizer: abrio.topics.organizer,
    key: r.apertura.key,
    devices: data.devices,
    flags: data.flags,
    maxBatches: data.max_batches,
    notBefore: data.not_before,
    endsAt: data.ends_at,
    tailDays: data.tail_days,
    listLock: data.list_lock,
    terms: data.terms,
    meta: data.meta,
  };
  // La lista y quiénes ganaron se comparan si las tandas son las mismas: si no, son de otro momento de la noche.
  const { batches } = r.red;
  const ultima = batches[batches.length - 1];
  let deLaLista: Campos = {};
  if (r.entero && ultima && e.batches === batches.length) {
    deLaLista = {
      count: ultima.count,
      commitment: bytesToHex(ultima.commitment),
      // El contrato suma a quienes ganaron en una tanda recién al sellar la siguiente (§9.4).
      won: deMenorAMayor(new Set(r.red.results().flatMap((x) => (x.batch < ultima.batch ? x.used : [])))),
      retired: deMenorAMayor(batches.flatMap((b) => [...b.retire])),
    };
  }
  const campo = queNoCoincide({ ...deLaApertura, ...deLaLista }, e as unknown as Campos);
  if (campo !== null) problema(a, "estado-distinto", null, { detalle: campo });

  for (const t of estado.tandas) {
    const b = batches[t.batch - 1];
    if (!b) continue;
    const sellada = { round: b.round, count: b.count, commitment: bytesToHex(b.commitment), prizes: b.prizes, alternates: b.alternates, pool: b.pool };
    const distinto = queNoCoincide(sellada, t as unknown as Campos);
    if (distinto !== null) problema(a, "estado-distinto", b.batch, { detalle: distinto });
    else if (b.selected && t.selected) {
      const elegidos = queNoCoincide({ selected: b.selected, randomness: r.semillas.get(b.batch) }, t as unknown as Campos);
      if (elegidos !== null) problema(a, "elegidos-distintos", b.batch, { detalle: elegidos });
    }
  }
}
