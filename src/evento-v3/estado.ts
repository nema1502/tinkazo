import { bytesToHex } from "@noble/hashes/utils.js";
import type { Lang } from "../idioma";
import { canonicalList } from "../protocol/canonical";
import { eventId } from "../protocol/v3";
import { etiquetaDe, leerEtiqueta, textoDelPremio } from "./etiqueta";
import { elegir, lineasQueEntran } from "./lineas";
import { cuantasPersonas, leerAusencias, personaDe, resolverTanda, type ResultadoDeLaTanda } from "./personas";
import type { PlanDeLaTanda } from "./plan";

/**
 * El evento como lo lleva este aparato: lo que se escribió, lo que ya se selló y lo que falta mandar (docs/protocolo-v3.md §5
 * a §9). Sin red ni pantalla. Cada función recibe un evento y devuelve otro: nada se cambia en el lugar, y todo lo que hay acá
 * se puede escribir como JSON y volver a leer (`guardado.ts`).
 *
 * Lo que no está escrito se calcula siempre de lo que sí: quiénes ganaron, quiénes pueden salir y qué premios faltan no se
 * guardan, así no pueden contradecirse.
 *
 * Las rondas, los números de sala y las horas de 64 bits van como texto decimal, porque JSON no los sabe escribir.
 */

/** Una línea ya sellada, con la tanda en que entró. Su lugar en `lista` es su número para toda la noche. */
export interface LineaDelEvento {
  readonly nombre: string;
  readonly tanda: number;
}

/** Un premio del programa de la noche. */
export interface PremioDelPrograma {
  /** Va en la etiqueta que se compromete. No cambia aunque el programa se ordene de otra forma. El 1 es el mayor. */
  readonly numero: number;
  /** Lo que se lee: «Taza», sin número. Uno sin texto se llama Premio, y ya lo trae puesto. */
  readonly texto: string;
  /** Se pidió sortearlo solo. */
  readonly aparte?: boolean;
}

/** Una transacción que ya entró. Lo que no se sepa no va. */
export interface Transaccion {
  readonly hash: string;
  /** El pedido firmado, en XDR: lo que lleva el recibo. */
  readonly sobre?: string;
  readonly bloque?: number;
  /** La hora de cierre del bloque, en segundos. */
  readonly hora?: number;
}

export interface TandaDelEvento {
  readonly tanda: number;
  /** Los números de los premios en el programa, en el orden de los lugares: el primero es el mayor. */
  readonly premios: readonly number[];
  /** Las etiquetas tal como se comprometieron, una por premio. */
  readonly etiquetas: readonly string[];
  readonly suplentes: number;
  /** Otra vuelta con todos. */
  readonly conTodos: boolean;
  /** Cuántas líneas tiene la lista hasta esta tanda. */
  readonly cantidad: number;
  /** La huella de la lista hasta esta tanda. */
  readonly huella: string;
  /** Las líneas que se retiraron en este sello. */
  readonly retiradas: readonly number[];
  readonly ronda: string;
  readonly sello: Transaccion;
  /** La semilla de la tanda, cuando ya salió su número. */
  readonly semilla?: string;
  /** La firma de drand de su ronda, comprimida, para el recibo. */
  readonly firma?: string;
  /** Las líneas elegidas: primero los premios, después los suplentes. Null hasta que sale el número. */
  readonly elegidas: readonly number[] | null;
  /** Los lugares que se tocaron con No está, en orden. Se cambian hasta que se manda el sello siguiente. */
  readonly noEstaban: readonly number[];
  /** Lo que se declaró de esta tanda en el sello siguiente o en el cierre. Null mientras no se declaró. */
  readonly declaradas: readonly number[] | null;
  /** Los premios que la sala ya vio, por su posición en la tanda y en el orden en que los vio. */
  readonly mostrados: readonly number[];
  /** La red ya guardó lo que salió. */
  readonly grabada: boolean;
  /** La transacción que lo grabó, si fue aparte. */
  readonly grabacion?: Transaccion;
}

/** Lo que se mandó y todavía no se sabe cómo terminó. Se guarda antes de mandarlo. */
export interface PedidoEnCurso {
  readonly tipo: "abrir" | "sellar" | "grabar" | "cerrar";
  readonly tanda: number;
  /** La hora límite del pedido, en segundos. Cero si no lleva. */
  readonly horaLimite: number;
  /** El plan que lleva una apertura o un sello, para mandar otra vez lo mismo y para anotarlo si entró. */
  readonly plan?: PlanDeLaTanda;
  /** El plazo del evento, en segundos. Una apertura lo lleva siempre: sin él no se guarda. */
  readonly terminaA?: number;
  /** Las ausencias que lleva un cierre. */
  readonly ausencias?: readonly number[];
  readonly hash?: string;
  readonly sobre?: string;
  readonly secuencia?: string;
  /** El último bloque que se conocía al mandarlo. */
  readonly desdeBloque?: number;
}

export interface Apertura extends Transaccion {
  /** El número de sala. Sin él, todavía no se leyó. */
  readonly sala?: string;
  /**
   * La hora del bloque de la apertura, en segundos, como la dio el contrato: en lo que devolvió `open` o en el evento leído de la
   * red, nunca del reloj del aparato. La pide el cierre (§5.5). Sin ella, todavía no se leyó.
   */
  readonly abiertoA?: string;
  /** Hasta cuándo se puede sellar, en segundos. */
  readonly terminaA: number;
}

/**
 * Sube cuando cambia la forma de lo guardado o una regla con que se calcula. La 1 elegía con la huella de la lista, y no con la de
 * la cuenta (§7.2): seguir un evento suyo daría otros elegidos.
 */
export const VERSION_DEL_EVENTO = 2;

export interface EventoV3 {
  readonly v: typeof VERSION_DEL_EVENTO;
  /** Sube con cada guardado: con ella una pestaña sabe que otra guardó algo más nuevo. */
  readonly revision: number;
  readonly red: string;
  /** La cuenta que organiza. */
  readonly cuenta: string;
  readonly contrato: string;
  /** La clave del evento: 32 bytes al azar. Sale en la red al abrir. */
  readonly clave: string;
  /** El secreto del evento: 32 bytes al azar. No sale nunca de los aparatos de quien organiza. */
  readonly secreto: string;
  /** Cuándo se armó, en milisegundos. */
  readonly creado: number;
  /** Las otras cuentas de quien organiza que también pueden sellar. */
  readonly aparatos: readonly string[];
  /** Se anunció otra vuelta con todos al final. Queda fijo al abrir. */
  readonly otraVuelta: boolean;
  readonly programa: readonly PremioDelPrograma[];
  /** Las líneas selladas, en su orden. */
  readonly lista: readonly LineaDelEvento[];
  /** Lo que se escribió y todavía no se selló. Entra en la próxima tanda, salvo las líneas de quien ya ganó. */
  readonly llegadas: readonly string[];
  /** Las líneas que se borraron del cuadro y se retiran en la próxima tanda. */
  readonly retiros: readonly number[];
  readonly tandas: readonly TandaDelEvento[];
  readonly pedido: PedidoEnCurso | null;
  readonly apertura: Apertura | null;
  readonly cierre: Transaccion | null;
}

/* ------------------------------------------------------------------- armar */

/** 32 bytes al azar, en hexadecimal: para la clave y para el secreto. */
export const alAzar32 = (): string => bytesToHex(crypto.getRandomValues(new Uint8Array(32)));

export interface DatosDelEvento {
  readonly red: string;
  readonly cuenta: string;
  readonly contrato: string;
  /** Ahora, en milisegundos. */
  readonly ahora: number;
  readonly aparatos?: readonly string[];
  readonly programa?: readonly PremioDelPrograma[];
  readonly otraVuelta?: boolean;
  readonly clave?: string;
  readonly secreto?: string;
}

/** Un evento nuevo, sin abrir. La clave y el secreto nacen acá, así se guardan antes de mandar nada. */
export function nuevoEvento(d: DatosDelEvento): EventoV3 {
  return {
    v: VERSION_DEL_EVENTO,
    revision: 0,
    red: d.red,
    cuenta: d.cuenta,
    contrato: d.contrato,
    clave: d.clave ?? alAzar32(),
    secreto: d.secreto ?? alAzar32(),
    creado: d.ahora,
    aparatos: [...(d.aparatos ?? [])],
    otraVuelta: d.otraVuelta ?? false,
    programa: [...(d.programa ?? [])],
    lista: [],
    llegadas: [],
    retiros: [],
    tandas: [],
    pedido: null,
    apertura: null,
    cierre: null,
  };
}

/** El número del evento en la red, en hexadecimal. La clave es siempre común (`planDeApertura`): con una durable sería otro número. */
export const numeroDelEvento = (e: Pick<EventoV3, "cuenta" | "clave">): string => eventId(e.cuenta, e.clave, false);

/** El programa de unos premios escritos de arriba para abajo: el primero es el mayor. `idioma` da nombre a los que no tienen texto. */
export const programaDe = (textos: readonly string[], idioma: Lang): PremioDelPrograma[] => textos.map((t, i) => ({ numero: i + 1, texto: textoDelPremio(t, idioma) }));

/** Suma un premio al final, con el número que sigue. */
export function sumarPremio(e: EventoV3, texto: string, idioma: Lang, aparte = false): EventoV3 {
  const numero = Math.max(0, ...e.programa.map((p) => p.numero)) + 1;
  return ponerPrograma(e, [...e.programa, { numero, texto, ...(aparte ? { aparte } : {}) }], idioma);
}

/**
 * Cambia el programa. Un premio que ya se selló sigue estando y conserva su texto, porque su etiqueta ya está comprometida. Los
 * números no se repiten.
 */
export function ponerPrograma(e: EventoV3, programa: readonly PremioDelPrograma[], idioma: Lang): EventoV3 {
  if (new Set(programa.map((p) => p.numero)).size !== programa.length || programa.some((p) => !Number.isSafeInteger(p.numero) || p.numero < 1)) {
    throw new RangeError("cada premio del programa lleva su número, desde 1 y sin repetir");
  }
  const sellados = premiosSellados(e);
  const estan = new Set(programa.map((p) => p.numero));
  const faltan = e.programa.filter((p) => sellados.has(p.numero) && !estan.has(p.numero));
  const como = (p: PremioDelPrograma): PremioDelPrograma => {
    const etiqueta = sellados.get(p.numero);
    return { ...p, texto: etiqueta === undefined ? textoDelPremio(p.texto, idioma) : leerEtiqueta(etiqueta).texto };
  };
  return { ...e, programa: [...faltan, ...programa].map(como) };
}

/** La etiqueta con que se comprometió cada premio que ya se selló, por su número. */
function premiosSellados(e: EventoV3): Map<number, string> {
  const m = new Map<number, string>();
  for (const t of e.tandas) t.premios.forEach((n, i) => m.set(n, t.etiquetas[i] as string));
  return m;
}

/** La etiqueta de un premio: la que ya se comprometió, si se sortea de nuevo. */
export function etiquetaDelPremio(e: EventoV3, numero: number): string | null {
  const premio = e.programa.find((p) => p.numero === numero);
  // El programa ya trae el nombre en su idioma. El español es para uno guardado sin texto: vacía no va nunca.
  return premiosSellados(e).get(numero) ?? (premio ? etiquetaDe(numero, premio.texto, "es") : null);
}

/** Prende o apaga la otra vuelta con todos. Después de abrir ya no se cambia: se anuncia al abrir. */
export function ponerOtraVuelta(e: EventoV3, si: boolean): EventoV3 {
  return e.apertura !== null || seEstaMandando(e) ? e : { ...e, otraVuelta: si };
}

/* --------------------------------------------------------- lo que ya se sabe */

export const ultimaTanda = (e: EventoV3): TandaDelEvento | null => e.tandas[e.tandas.length - 1] ?? null;

/** Hay un sello o un cierre en camino: lo que lleva ya no se cambia. Una grabación no frena nada. */
export const seEstaMandando = (e: EventoV3): boolean => e.pedido !== null && e.pedido.tipo !== "grabar";

const nombreEn =
  (e: EventoV3) =>
  (linea: number): string =>
    e.lista[linea]?.nombre ?? "";

/** Lo ya resuelto de cada tanda. Una tanda nunca se cambia en el lugar, y las líneas que ya se sellaron tampoco. */
const resueltas = new WeakMap<TandaDelEvento, ResultadoDeLaTanda>();

/** Quién se lleva cada premio de una tanda, con las ausencias de hasta ahora. Null si todavía no salió su número. */
export function resultadoDe(e: EventoV3, tanda: number): ResultadoDeLaTanda | null {
  const t = e.tandas[tanda - 1];
  if (!t || t.elegidas === null) return null;
  const ya = resueltas.get(t);
  if (ya) return ya;
  const elegidas = { premios: t.premios.length, suplentes: t.suplentes, elegidas: t.elegidas };
  const r = t.declaradas === null ? resolverTanda(elegidas, nombreEn(e), t.noEstaban) : leerAusencias(elegidas, nombreEn(e), t.declaradas);
  if (r === null) throw new RangeError("una ausencia guardada que no sigue la regla");
  resueltas.set(t, r);
  return r;
}

const deMenorAMayor = (lineas: Iterable<number>): number[] => [...lineas].sort((a, b) => a - b);

/** Las líneas que ganaron en las primeras `hasta` tandas: los premios y los suplentes que se llamaron. */
export function ganaron(e: EventoV3, hasta = e.tandas.length): number[] {
  const w = new Set<number>();
  for (let i = 1; i <= hasta; i++) for (const x of resultadoDe(e, i)?.usadas ?? []) w.add(x);
  return deMenorAMayor(w);
}

/**
 * Las personas que ya no vuelven a entrar, con cualquiera de sus líneas, y por qué. A quien se tocó con No está no se le dice que
 * ganó: salió, pero no se llevó nada. Si ganó en otra tanda, vale que ganó.
 */
export function quienesYaSalieron(e: EventoV3): Map<string, "gano" | "no-estaba"> {
  const personas = new Map<string, "gano" | "no-estaba">();
  for (const t of e.tandas) {
    const r = resultadoDe(e, t.tanda);
    const conPremio = new Set(r?.duenos);
    for (const x of r?.usadas ?? []) {
      const persona = personaDe(nombreEn(e)(x));
      if (conPremio.has(x)) personas.set(persona, "gano");
      else if (!personas.has(persona)) personas.set(persona, "no-estaba");
    }
  }
  return personas;
}

/** Las personas que no estaban en una tanda en que se sorteó alguno de esos premios. */
export function quienesFaltaron(e: EventoV3, premios: readonly number[]): Set<string> {
  const tandas = e.tandas.filter((t) => t.premios.some((n) => premios.includes(n)));
  const ausencias = tandas.flatMap((t) => resultadoDe(e, t.tanda)?.ausencias ?? []);
  return new Set(ausencias.filter((a) => a.motivo === "no-estaba").map((a) => personaDe(nombreEn(e)(a.linea))));
}

/** Las líneas que se retiraron hasta una tanda. */
export const retiradas = (e: EventoV3, hasta = e.tandas.length): number[] => deMenorAMayor(new Set(e.tandas.slice(0, hasta).flatMap((t) => t.retiradas)));

/** Las líneas que no podían salir en una tanda ya sellada, de menor a mayor. */
export function afueraDe(e: EventoV3, tanda: number): number[] {
  const t = e.tandas[tanda - 1];
  if (!t) throw new RangeError("esa tanda no está sellada");
  return deMenorAMayor(new Set([...retiradas(e, tanda), ...(t.conTodos ? [] : ganaron(e, tanda - 1))]));
}

export interface QuienesPueden {
  /** Las líneas de la lista: la posición `p` del show es `lineas[p]`. */
  readonly lineas: readonly number[];
  /** Los nombres que recibe el show, en el mismo orden. */
  readonly nombres: readonly string[];
  readonly personas: number;
}

/** Quiénes pueden salir en una tanda sellada. */
export function quienesPueden(e: EventoV3, tanda: number): QuienesPueden {
  const lineas = lineasQueEntran(e.tandas[tanda - 1]?.cantidad ?? 0, afueraDe(e, tanda));
  const nombres = lineas.map(nombreEn(e));
  return { lineas, nombres, personas: cuantasPersonas(nombres) };
}

/**
 * Lo que tiene que decir la red del evento después de su último sello. Si no dice esto, otro aparato siguió la noche o algo no
 * cuadra, y no se muestra ningún resultado hasta volver a leer. Quienes ganaron van sin la última tanda, como los guarda el
 * contrato.
 */
export interface LoQueDiceLaRed {
  readonly tandas: number;
  readonly cantidad: number;
  readonly huella: string;
  readonly ganaron: readonly number[];
  readonly retiradas: readonly number[];
}
export function loQueDiceLaRed(e: EventoV3): LoQueDiceLaRed | null {
  const t = ultimaTanda(e);
  if (!t) return null;
  return { tandas: t.tanda, cantidad: t.cantidad, huella: t.huella, ganaron: ganaron(e, t.tanda - 1), retiradas: retiradas(e) };
}

/** Cuántas veces se puede volver a sortear un premio que quedó sin dueño. */
export const MAX_DE_NUEVO = 2;

/**
 * - `falta`: todavía no se sorteó.
 * - `en-juego`: está en una tanda sellada que espera su número.
 * - `con-dueno`: ya es de alguien.
 * - `de-nuevo`: quedó sin dueño y se puede volver a sortear.
 * - `sin-dueno`: quedó sin dueño y ya se sorteó de nuevo las veces que se puede.
 */
export type EstadoDelPremio = "falta" | "en-juego" | "con-dueno" | "de-nuevo" | "sin-dueno";

export function estadoDelPremio(e: EventoV3, numero: number): EstadoDelPremio {
  const veces = e.tandas.filter((t) => t.premios.includes(numero));
  const ultima = veces[veces.length - 1];
  if (!ultima) return "falta";
  const r = resultadoDe(e, ultima.tanda);
  if (r === null) return "en-juego";
  if (r.duenos[ultima.premios.indexOf(numero)] !== null) return "con-dueno";
  return veces.length > MAX_DE_NUEVO ? "sin-dueno" : "de-nuevo";
}

/** Los premios del programa que se pueden sortear ahora, en el orden del programa. */
export const premiosQueFaltan = (e: EventoV3): PremioDelPrograma[] => e.programa.filter((p) => ["falta", "de-nuevo"].includes(estadoDelPremio(e, p.numero)));

/** La última tanda tiene ausencias que la red todavía no sabe: solo quedan con el sello siguiente o con el cierre. */
export function faltaAnotar(e: EventoV3): boolean {
  const t = ultimaTanda(e);
  return t !== null && e.cierre === null && t.declaradas === null && (resultadoDe(e, t.tanda)?.ausencias.length ?? 0) > 0;
}

/* ------------------------------------------------------------- lo que se escribe */

export interface LecturaDelCuadro {
  readonly evento: EventoV3;
  /** Las personas que ganaron y siguen en el cuadro, con cualquiera de sus líneas: no vuelven a entrar. */
  readonly yaGanaron: readonly string[];
  /** Las que salieron, no estaban y siguen en el cuadro. Tampoco vuelven a entrar, y no ganaron nada. */
  readonly noEstaban: readonly string[];
  /** Nombres que se retiraron en un sello anterior y se volvieron a escribir. No entran así: hay que escribirlos distinto. */
  readonly noVuelven: readonly string[];
}

/**
 * Pasa al evento lo que dice el cuadro de la lista, entero. Escribir los nombres en otro orden o pegar de nuevo la lista
 * completa no cambia el número de nadie: lo nuevo va al final, y una línea sellada que ya no está se retira en la próxima
 * tanda. Que falte alguien que ya ganó no lo retira: ya está afuera, y si se borró solo del cuadro no quiere decir que se fue.
 */
export function leerCuadro(e: EventoV3, texto: string): LecturaDelCuadro {
  const nombres = canonicalList(texto);
  const lineaDe = new Map(e.lista.map((l, i) => [l.nombre, i]));
  const gano = new Set(ganaron(e));
  const yaSalieron = quienesYaSalieron(e);
  const seRetiraron = new Set(retiradas(e));
  const yaGanaron = new Set<string>();
  const noEstaban = new Set<string>();
  const noVuelven: string[] = [];
  const llegadas: string[] = [];
  const estan = new Set<number>();
  for (const nombre of nombres) {
    const linea = lineaDe.get(nombre);
    if (linea !== undefined) estan.add(linea);
    // Una línea nueva queda anotada aunque sea de alguien que ganó: si se deshace un No está, puede volver a valer.
    if (linea === undefined) llegadas.push(nombre);
    const porQue = yaSalieron.get(personaDe(nombre));
    if (porQue !== undefined) (porQue === "gano" ? yaGanaron : noEstaban).add(personaDe(nombre));
    else if (linea !== undefined && seRetiraron.has(linea)) noVuelven.push(nombre);
  }
  const antes = new Set(e.retiros);
  const retiros = e.lista.map((_, i) => i).filter((i) => !estan.has(i) && !seRetiraron.has(i) && (antes.has(i) || !gano.has(i)));
  return { evento: { ...e, llegadas, retiros }, yaGanaron: [...yaGanaron], noEstaban: [...noEstaban], noVuelven };
}

/* ------------------------------------------------------------- lo que va pasando */

/** Anota lo que se está por mandar. Va siempre antes de mandarlo, y se guarda antes también. */
export const conPedido = (e: EventoV3, pedido: PedidoEnCurso): EventoV3 => ({ ...e, pedido });

/** Suelta un pedido que se sabe que no entró ni puede entrar. La lista y lo que se escribió quedan como estaban. */
export const sinPedido = (e: EventoV3): EventoV3 => ({ ...e, pedido: null });

/** Lo que la red contestó de un sello que entró. */
export interface SelloQueEntro extends Transaccion {
  readonly ronda: bigint | string;
  /** El número de sala y la hora de la apertura, si vino con una: los dos como los devolvió `open`. */
  readonly sala?: bigint | string;
  readonly abiertoA?: bigint | string;
  readonly terminaA?: number;
}

/** Lo que el contrato dice de la apertura, como se guarda. Lo que no se sabe no va. */
const deLaApertura = ({ sala, abiertoA }: Pick<SelloQueEntro, "sala" | "abiertoA">): Pick<Apertura, "sala" | "abiertoA"> => ({
  ...(sala === undefined ? {} : { sala: String(sala) }),
  ...(abiertoA === undefined ? {} : { abiertoA: String(abiertoA) }),
});

const cambiarTanda = (e: EventoV3, tanda: number, cambio: Partial<TandaDelEvento>): EventoV3 => ({
  ...e,
  tandas: e.tandas.map((t) => (t.tanda === tanda ? { ...t, ...cambio } : t)),
});

/** Solo lo que es de la transacción, sin lo que no se sabe. */
const transaccion = (t: Transaccion): Transaccion => ({
  hash: t.hash,
  ...(t.sobre === undefined ? {} : { sobre: t.sobre }),
  ...(t.bloque === undefined ? {} : { bloque: t.bloque }),
  ...(t.hora === undefined ? {} : { hora: t.hora }),
});

/**
 * Lo mismo, con el pedido firmado que se guardó antes de mandarlo si quien avisa no lo trae: sin él, el recibo no se puede armar.
 * Solo si es la misma transacción, que se sabe por su hash: la tanda también la pudo mandar otro aparato.
 */
const conSuSobre = (e: EventoV3, t: Transaccion): Transaccion =>
  transaccion(t.sobre === undefined && e.pedido?.sobre !== undefined && e.pedido.hash === t.hash ? { ...t, sobre: e.pedido.sobre } : t);

/** El plazo con que se abrió: el que dice la red, o el que llevaba el pedido. Con otro valor, la noche no dejaría sellar más. */
function plazoDeLaApertura(e: EventoV3, entro: SelloQueEntro): number {
  const plazo = [entro.terminaA, e.pedido?.terminaA].find((s): s is number => s !== undefined && Number.isSafeInteger(s) && s > 0);
  if (plazo === undefined) throw new RangeError("una apertura lleva su plazo");
  return plazo;
}

/**
 * El sello entró: la lista crece, lo declarado queda fijo y la tanda espera su número. Anotar dos veces la misma tanda no
 * cambia nada. Quien se sumó con el sello en camino queda para la próxima, y quien se borró mientras tanto, para retirarse.
 */
export function tandaSellada(e: EventoV3, plan: PlanDeLaTanda, entro: SelloQueEntro): EventoV3 {
  if (plan.tanda <= e.tandas.length) return e;
  if (plan.tanda !== e.tandas.length + 1) throw new RangeError("las tandas se anotan en orden");
  const grabada = plan.tanda === 1 ? e : cambiarTanda(e, plan.tanda - 1, { declaradas: [...plan.ausencias], grabada: true });
  const sumadas = plan.suman.map((nombre) => ({ nombre, tanda: plan.tanda }));
  const seBorraron = plan.suman.flatMap((nombre, i) => (e.llegadas.includes(nombre) ? [] : [e.lista.length + i]));
  const yaRetiradas = new Set(plan.retiran.map((r) => r.linea));
  const sello = conSuSobre(e, entro);
  const nueva: TandaDelEvento = {
    tanda: plan.tanda,
    premios: [...plan.premios],
    etiquetas: [...plan.etiquetas],
    suplentes: plan.suplentes,
    conTodos: plan.conTodos,
    cantidad: plan.cantidad,
    huella: plan.huella,
    retiradas: plan.retiran.map((r) => r.linea),
    ronda: String(entro.ronda),
    sello,
    elegidas: null,
    noEstaban: [],
    declaradas: null,
    mostrados: [],
    grabada: false,
  };
  return {
    ...grabada,
    lista: [...e.lista, ...sumadas],
    llegadas: e.llegadas.filter((n) => !plan.suman.includes(n)),
    retiros: [...e.retiros.filter((x) => !yaRetiradas.has(x)), ...seBorraron],
    tandas: [...grabada.tandas, nueva],
    pedido: null,
    apertura: e.apertura ?? { ...sello, terminaA: plazoDeLaApertura(e, entro), ...deLaApertura(entro) },
  };
}

/**
 * Se leyó el evento de la red: completa el número de sala y la hora de la apertura si faltaban, y no cambia lo que ya estaba. Es
 * para una respuesta de `open` que se perdió, y para un guardado que se dañó.
 */
export function seLeyoLaApertura(e: EventoV3, leido: Pick<SelloQueEntro, "sala" | "abiertoA">): EventoV3 {
  const a = e.apertura;
  if (a === null) return e;
  const faltaba = deLaApertura({ sala: a.sala === undefined ? leido.sala : undefined, abiertoA: a.abiertoA === undefined ? leido.abiertoA : undefined });
  return Object.keys(faltaba).length === 0 ? e : { ...e, apertura: { ...a, ...faltaba } };
}

/** Las líneas que salen en una tanda sellada con esa semilla: primero los premios, después los suplentes. */
export function elegidasCon(e: EventoV3, tanda: number, semilla: string): number[] {
  const t = e.tandas[tanda - 1];
  if (!t) throw new RangeError("esa tanda no está sellada");
  const lugares = t.premios.length + t.suplentes;
  return elegir(semilla, { evento: numeroDelEvento(e), tanda, huella: t.huella, cantidad: t.cantidad, afuera: afueraDe(e, tanda), lugares });
}

/** Salió el número de la última tanda: con su semilla se sabe quiénes salieron. Repetirlo no cambia nada. */
export function salioElNumero(e: EventoV3, tanda: number, semilla: string, firma?: string): EventoV3 {
  const t = e.tandas[tanda - 1];
  if (!t || t.elegidas !== null) return e;
  return cambiarTanda(e, tanda, { semilla, elegidas: elegidasCon(e, tanda, semilla), ...(firma === undefined ? {} : { firma }) });
}

/** La sala vio un premio, por su posición en la tanda. */
export function seMostro(e: EventoV3, tanda: number, premio: number): EventoV3 {
  const t = e.tandas[tanda - 1];
  if (!t || t.elegidas === null || premio < 0 || premio >= t.premios.length || t.mostrados.includes(premio)) return e;
  return cambiarTanda(e, tanda, { mostrados: [...t.mostrados, premio] });
}

/** ¿Se puede tocar No está en la última tanda? No con un sello o un cierre en camino: ya lleva sus ausencias. */
const sePuedeCambiar = (e: EventoV3): TandaDelEvento | null => {
  const t = ultimaTanda(e);
  return t !== null && t.elegidas !== null && t.declaradas === null && e.cierre === null && !seEstaMandando(e) ? t : null;
};

/** No está quien tiene ese premio de la última tanda. Null si ahora no se puede, o si ese premio no tiene a nadie. */
export function noEsta(e: EventoV3, premio: number): EventoV3 | null {
  const t = sePuedeCambiar(e);
  const lugar = t ? (resultadoDe(e, t.tanda)?.lugares[premio] ?? null) : null;
  return t === null || lugar === null ? null : cambiarTanda(e, t.tanda, { noEstaban: [...t.noEstaban, lugar] });
}

/** Deshace el último No está. Null si no hay ninguno o si ya se mandó. */
export function deshacerNoEsta(e: EventoV3): EventoV3 | null {
  const t = sePuedeCambiar(e);
  return t === null || t.noEstaban.length === 0 ? null : cambiarTanda(e, t.tanda, { noEstaban: t.noEstaban.slice(0, -1) });
}

/** La red guardó lo que salió en una tanda. */
export function seGrabo(e: EventoV3, tanda: number, con?: Transaccion): EventoV3 {
  const suelto = e.pedido?.tipo === "grabar" && e.pedido.tanda === tanda ? sinPedido(e) : e;
  return cambiarTanda(suelto, tanda, { grabada: true, ...(con ? { grabacion: conSuSobre(e, con) } : {}) });
}

/** El evento quedó cerrado, con las ausencias que llevó el cierre. */
export function seCerro(e: EventoV3, ausencias: readonly number[], con: Transaccion): EventoV3 {
  if (e.cierre !== null) return e;
  const t = ultimaTanda(e);
  const anotado = t === null ? e : cambiarTanda(e, t.tanda, { declaradas: [...ausencias] });
  return { ...anotado, pedido: null, cierre: conSuSobre(e, con) };
}
