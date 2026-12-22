import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import {
  FLAG_EVERYONE_ROUNDS,
  MAX_BATCHES,
  MAX_OUT,
  MAX_PLACES,
  MIN_MARGIN,
  marginOk,
  metaFits,
  programHash,
  type CloseArgs,
  type FirstSeal,
  type OpenArgs,
} from "../protocol/v3";
import {
  estadoDelPremio,
  etiquetaDelPremio,
  faltaAnotar,
  ganaron,
  quienesFaltaron,
  quienesYaSalieron,
  resultadoDe,
  retiradas,
  seEstaMandando,
  ultimaTanda,
  type EventoV3,
} from "./estado";
import { huellaDeLaTanda, lineasQueEntran, type HuellaDeLosQueLlegan } from "./lineas";
import { lineasPorPersona, personaDe } from "./personas";

/**
 * El plan de una tanda: de lo escrito y lo ya sellado sale quiénes se suman, quiénes se retiran, qué ausencias se declaran, qué
 * premios van con qué etiqueta, cuántos suplentes y cuántos entran, con los argumentos del sello listos
 * (docs/protocolo-v3.md §9). Sin red ni pantalla: si algo no deja sellar, lo dice antes del toque.
 *
 * Los nombres y los tipos de los argumentos son los del protocolo. Si el contrato cambia uno, cambia acá y en ningún otro lado.
 */

/** Segundos desde que la aplicación arma un pedido hasta su hora límite. */
export const HORA_LIMITE_S = 240;
/** Cuánto se puede sellar en un evento desde que se abre. */
export const PLAZO_DEL_EVENTO_S = 12 * 3600;
/** Los días que el evento vive en la red después de su último número. */
export const DIAS_DE_VIDA = 7;

/** Por qué se retira una línea: se borró del cuadro, esa persona ya ganó con otra de sus líneas, o salió y no estaba. */
export type MotivoDelRetiro = "se-borro" | "gano-con-otra" | "no-estaba";

export interface RetiroPlaneado {
  readonly linea: number;
  readonly nombre: string;
  readonly motivo: MotivoDelRetiro;
}

/** El plan es todo texto, números y listas: se guarda con el pedido tal cual. */
export interface PlanDeLaTanda {
  readonly tanda: number;
  /** Los números de los premios en el programa, en el orden de los lugares. */
  readonly premios: readonly number[];
  readonly etiquetas: readonly string[];
  readonly suplentes: number;
  readonly conTodos: boolean;
  /** Los nombres que se suman, en su orden. */
  readonly suman: readonly string[];
  readonly retiran: readonly RetiroPlaneado[];
  /** Los lugares de la tanda anterior que se declaran, en su orden. */
  readonly ausencias: readonly number[];
  /** Cuántas líneas tiene la lista con quienes se suman, y su huella. */
  readonly cantidad: number;
  readonly huella: string;
  /** Las líneas que no pueden salir, de menor a mayor. */
  readonly afuera: readonly number[];
  /** «Entran 38»: cuántas líneas y cuántas personas pueden salir. */
  readonly entran: { readonly lineas: number; readonly personas: number };
  /** Los argumentos del sello. */
  readonly sello: FirstSeal & { readonly when: { readonly now: number } };
}

/**
 * Lo que no deja sellar:
 * - `cerrado`, `mandando`: el evento terminó, o hay un sello o un cierre en camino.
 * - `falta-el-numero`: todavía no se sabe quién salió en la tanda anterior.
 * - `sin-premios`, `premio-que-no-esta`: no se eligió ninguno, o se eligió uno repetido o que el programa no tiene.
 * - `premio-que-no-va`: ya es de alguien, espera su número, o se sorteó de nuevo las veces que se puede.
 * - `sin-anunciar`: otra vuelta con todos en un evento que no la anunció al abrir.
 * - `faltan-personas`: quedan menos personas que premios, o menos de dos.
 * - `demasiados`: más premios, tandas o gente afuera que lo que admite un evento.
 *
 * Y lo que solo frena el cierre:
 * - `falta-la-hora`: no se sabe la hora de la apertura. Se lee el evento de la red, se anota (`seLeyoLaApertura`) y se pide de nuevo.
 */
export type Freno =
  | "cerrado"
  | "mandando"
  | "falta-el-numero"
  | "sin-premios"
  | "premio-que-no-esta"
  | "premio-que-no-va"
  | "sin-anunciar"
  | "faltan-personas"
  | "demasiados"
  | "falta-la-hora";

export type ConFreno = { readonly ok: false; readonly freno: Freno };
export type Planeada = { readonly ok: true; readonly plan: PlanDeLaTanda } | ConFreno;

export interface PedidoDeTanda {
  /** Los números de los premios del programa. El orden no importa: el lugar 1 es siempre el mayor. */
  readonly premios: readonly number[];
  readonly huellaDeLosQueLlegan: HuellaDeLosQueLlegan;
  /** Cuántos suplentes. Sin decirlo, o si no es un número, los de siempre (`suplentesPara`). */
  readonly suplentes?: number;
  readonly conTodos?: boolean;
  /** Segundos entre el sello y su número. Uno que la red no acepta cuenta como no dicho: va el mínimo. */
  readonly margen?: number;
  /** El texto público de la tanda. El que no entra se corta. */
  readonly texto?: string;
}

/** Con participaciones repetidas: los No está que cubre una tanda, y los lugares que van de más sobre el promedio. */
const NO_ESTAN = 3;
const LUGARES_DE_MAS = 4;

const suma = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * Cuántos suplentes lleva una tanda: dos si tiene varios premios y uno si es un premio solo. Nunca más de los que quedan.
 * `porPersona` son las líneas de cada persona que puede salir.
 *
 * El premio mayor, solo en su tanda, no lleva ninguno, tampoco con participaciones repetidas. Los suplentes ya se conocen cuando se
 * dice quién no está, y eso es la palabra de quien organiza (§8.2): podría ir diciendo que no están hasta llegar a quien quiere. Si
 * la persona no está, ese premio se sortea de nuevo en otra tanda, con un número que todavía nadie conoce (§8.6).
 *
 * Con participaciones repetidas la misma persona sale varias veces y cada vez gasta un lugar, así que se cuentan personas: los
 * premios más 3 No está. `nuevas` son las líneas de los demás cuando ya salieron quienes más tienen, así que alguien nuevo tarda en
 * aparecer, como mucho, `entran / nuevas` líneas en promedio. Sobre eso van 4 lugares más.
 *
 * La peor noche posible, en % de noches con un premio sin dueño habiendo a quién dárselo, con 3 No está en todas las tandas y los
 * premios repartidos en tandas de cualquier tamaño, hasta 30 (la cuenta, exacta, está en `suplentes.test.ts`):
 *
 *     personas   2 líneas   3 líneas   5 líneas   10 líneas
 *            6       0          0        0,01       0,12
 *           20       0          0        0,03       0,29
 *           60       0          0        0,06       0,37
 *          300       0        0,01       0,12       0,56
 *
 * Con 3 lugares más en vez de 4 llega a 1,86.
 */
export function suplentesPara(d: { readonly premios: number; readonly esElMayor: boolean; readonly porPersona: readonly number[] }): number {
  const { premios, esElMayor, porPersona } = d;
  if (premios === 1 && esElMayor) return 0;
  const entran = suma(porPersona);
  let quiere = premios > 1 ? 2 : 1;
  if (porPersona.length < entran) {
    const hacenFalta = premios + NO_ESTAN;
    const nuevas = entran - suma([...porPersona].sort((a, b) => b - a).slice(0, hacenFalta - 1));
    // Si casi toda la gente hace falta, no queda nadie nuevo y van todas las líneas.
    quiere = Math.ceil((hacenFalta * entran) / nuevas) + LUGARES_DE_MAS - premios;
  }
  return Math.max(0, Math.min(quiere, entran - premios, MAX_PLACES - premios));
}

/** Un texto cortado a lo que admite un sello, sin partir una letra. */
export function textoQueEntra(texto: string): string {
  if (metaFits(texto)) return texto;
  let entra = "";
  for (const letra of texto) {
    if (!metaFits(entra + letra)) break;
    entra += letra;
  }
  return entra;
}

const freno = (f: Freno): ConFreno => ({ ok: false, freno: f });

/** El plan de la tanda que sigue, o lo que la frena. No cambia el evento. */
export function planDeLaTanda(e: EventoV3, pide: PedidoDeTanda): Planeada {
  if (e.cierre !== null) return freno("cerrado");
  if (seEstaMandando(e)) return freno("mandando");
  const anterior = ultimaTanda(e);
  const tanda = e.tandas.length + 1;
  const loAnterior = anterior === null ? null : resultadoDe(e, anterior.tanda);
  if (anterior !== null && loAnterior === null) return freno("falta-el-numero");
  if (tanda > MAX_BATCHES) return freno("demasiados");

  // Los premios.
  const premios = [...pide.premios].sort((a, b) => a - b);
  if (premios.length === 0) return freno("sin-premios");
  if (premios.length > MAX_PLACES) return freno("demasiados");
  const etiquetas = premios.map((n) => (e.programa.some((p) => p.numero === n) ? etiquetaDelPremio(e, n) : null));
  if (new Set(premios).size !== premios.length || etiquetas.includes(null)) return freno("premio-que-no-esta");
  if (premios.some((n) => !["falta", "de-nuevo"].includes(estadoDelPremio(e, n)))) return freno("premio-que-no-va");
  const conTodos = pide.conTodos ?? false;
  if (conTodos && !e.otraVuelta) return freno("sin-anunciar");

  // La lista: quien ya salió no se suma con otra línea, y las que le quedan se retiran.
  const gano = new Set(ganaron(e));
  const yaSalieron = quienesYaSalieron(e);
  // En otra vuelta con todos vuelven quienes ya salieron, también quien no estaba (§7.1), pero no por el mismo premio.
  const faltaron = conTodos ? quienesFaltaron(e, premios) : new Set<string>();
  const suman = e.llegadas.filter((n) => !yaSalieron.has(personaDe(n)));
  const nombres = [...e.lista.map((l) => l.nombre), ...suman];
  const seRetiraron = new Set(retiradas(e));
  const seBorraron = new Set(e.retiros);
  const retiran = nombres.flatMap((nombre, linea): RetiroPlaneado[] => {
    if (seRetiraron.has(linea)) return [];
    const porQue = yaSalieron.get(personaDe(nombre));
    if (faltaron.has(personaDe(nombre))) return [{ linea, nombre, motivo: "no-estaba" }];
    if (!gano.has(linea) && porQue !== undefined) return [{ linea, nombre, motivo: porQue === "gano" ? "gano-con-otra" : porQue }];
    // Retirar a quien ya ganó solo cambia algo si puede haber otra vuelta con todos.
    return seBorraron.has(linea) && (!gano.has(linea) || e.otraVuelta) ? [{ linea, nombre, motivo: "se-borro" }] : [];
  });
  const fueraSiempre = new Set([...seRetiraron, ...retiran.map((r) => r.linea)]);
  const fueraEnTotal = new Set([...fueraSiempre, ...gano]);
  const afuera = [...(conTodos ? fueraSiempre : fueraEnTotal)].sort((a, b) => a - b);
  const pueden = lineasQueEntran(nombres.length, afuera).map((i) => nombres[i] as string);
  const porPersona = lineasPorPersona(pueden);
  const personas = porPersona.length;
  if (personas < Math.max(2, premios.length)) return freno("faltan-personas");

  // Los lugares.
  const mayor = Math.min(...e.programa.map((p) => p.numero));
  const deSiempre = suplentesPara({ premios: premios.length, esElMayor: premios[0] === mayor, porPersona });
  // Cuántos suplentes caben: de los que quedan, de los lugares de una tanda y de lo que admite el evento entero.
  const tope = Math.min(pueden.length, MAX_PLACES, MAX_OUT - fueraEnTotal.size) - premios.length;
  if (tope < 0) return freno("demasiados");
  // Un número que no lo es (un campo vacío mal leído) no llega al sello: van los de siempre.
  const quiere = pide.suplentes !== undefined && Number.isFinite(pide.suplentes) ? Math.floor(pide.suplentes) : deSiempre;
  const suplentes = Math.max(0, Math.min(quiere, tope));

  const lista = huellaDeLaTanda(anterior, suman, pide.huellaDeLosQueLlegan);
  const ausencias = loAnterior?.ausencias.map((a) => a.lugar) ?? [];
  const plan: PlanDeLaTanda = {
    tanda,
    premios,
    etiquetas: etiquetas as string[],
    suplentes,
    conTodos,
    suman,
    retiran,
    ausencias,
    cantidad: lista.cantidad,
    huella: lista.huella,
    afuera,
    entran: { lineas: pueden.length, personas },
    sello: {
      addCount: suman.length,
      addHash: lista.sumados,
      retire: retiran.map((r) => r.linea),
      absent: ausencias,
      prizes: premios.length,
      alternates: suplentes,
      pool: conTodos ? "everyone" : "remaining",
      when: { now: pide.margen !== undefined && marginOk(pide.margen) ? pide.margen : MIN_MARGIN },
      program: bytesToHex(programHash(etiquetas as string[])),
      meta: textoQueEntra(pide.texto ?? ""),
    },
  };
  return { ok: true, plan };
}

const iguales = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * ¿El plan que lleva un pedido es de este evento, y su sello dice lo mismo que el plan? Se mira al guardar, antes de mandarlo:
 * uno que no cuadra entra igual en la red, y después la tanda no se puede anotar. No mira lo que puede cambiar con el sello en
 * camino, que es lo escrito en el cuadro y el programa. Un plan sin la forma de un plan puede lanzar un error.
 */
export function planDeEsteEvento(e: EventoV3, plan: PlanDeLaTanda): boolean {
  const { sello } = plan;
  const anterior = ultimaTanda(e);
  const loAnterior = anterior === null ? null : resultadoDe(e, anterior.tanda);
  if (plan.tanda !== e.tandas.length + 1 || (anterior !== null && loAnterior === null)) return false;
  const nombres = [...e.lista.map((l) => l.nombre), ...plan.suman];
  if (new Set(nombres).size !== nombres.length) return false;
  const lineas = plan.retiran.map((r) => r.linea);
  const seRetiraron = retiradas(e);
  const fuera = new Set([...seRetiraron, ...lineas]);
  // Cada retiro es de una línea que está, con su nombre, y se retira una sola vez.
  if (fuera.size !== seRetiraron.length + lineas.length || plan.retiran.some((r) => nombres[r.linea] !== r.nombre)) return false;
  if (!plan.conTodos) for (const x of ganaron(e)) fuera.add(x);
  const lista = huellaDeLaTanda(anterior, plan.suman, () => hexToBytes(sello.addHash));
  return (
    iguales(plan.afuera, [...fuera].sort((a, b) => a - b)) &&
    iguales(plan.ausencias, loAnterior?.ausencias.map((a) => a.lugar) ?? []) &&
    plan.cantidad === lista.cantidad &&
    plan.huella === lista.huella &&
    plan.entran.lineas === plan.cantidad - plan.afuera.length &&
    plan.premios.length > 0 &&
    (!plan.conTodos || e.otraVuelta) &&
    sello.addCount === plan.suman.length &&
    sello.addHash === lista.sumados &&
    iguales(sello.retire, lineas) &&
    iguales(sello.absent, plan.ausencias) &&
    sello.prizes === plan.premios.length &&
    sello.alternates === plan.suplentes &&
    sello.pool === (plan.conTodos ? "everyone" : "remaining") &&
    sello.program === bytesToHex(programHash([...plan.etiquetas]))
  );
}

/**
 * Lo que lleva la apertura, además de la tanda 1 y la hora límite. `ahora` va en segundos. La clave es siempre común, sin
 * `DURABLE_KEY`: de eso depende `numeroDelEvento`.
 */
export function planDeApertura(e: EventoV3, ahora: number): Omit<OpenArgs, "time" | "validUntil" | "first" | "room"> {
  return {
    organizer: e.cuenta,
    key: e.clave,
    devices: e.aparatos,
    flags: e.otraVuelta ? FLAG_EVERYONE_ROUNDS : 0,
    maxBatches: 0,
    notBefore: 0n,
    endsAt: BigInt(Math.floor(ahora) + PLAZO_DEL_EVENTO_S),
    tailDays: DIAS_DE_VIDA,
    meta: "",
    terms: "00".repeat(32),
    listLock: null,
  };
}

/** ¿Todavía se puede sellar en este evento? `ahora` va en segundos. Sin abrir, siempre. */
export const dentroDelPlazo = (e: EventoV3, ahora: number): boolean => e.apertura === null || ahora <= e.apertura.terminaA;

export type CierrePlaneado = { readonly ok: true; readonly cierre: Pick<CloseArgs, "openedAt" | "batches" | "absent"> } | ConFreno;

/** Lo que lleva el cierre: de qué apertura es, cuántas tandas hubo y las ausencias de la última. */
export function planDelCierre(e: EventoV3): CierrePlaneado {
  if (e.cierre !== null || e.apertura === null) return freno("cerrado");
  if (seEstaMandando(e)) return freno("mandando");
  if (e.apertura.abiertoA === undefined) return freno("falta-la-hora");
  const t = ultimaTanda(e);
  const absent = t !== null && faltaAnotar(e) ? (resultadoDe(e, t.tanda)?.ausencias.map((a) => a.lugar) ?? []) : [];
  return { ok: true, cierre: { openedAt: BigInt(e.apertura.abiertoA), batches: e.tandas.length, absent } };
}
