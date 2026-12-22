import { bytesToHex } from "@noble/hashes/utils.js";
import { randomnessOf } from "../protocol/quicknet";
import { U64_MAX, roundTimeOf } from "../protocol/v3";
import { VERSION_DEL_EVENTO, elegidasCon, type EventoV3 } from "./estado";
import { MAX_NUMERO } from "./etiqueta";
import { leerAusencias, resolverTanda } from "./personas";
import { planDeEsteEvento } from "./plan";

/**
 * El evento guardado en este navegador: en `localStorage`, por red y por cuenta, durante 7 días. Perderlo a mitad de la noche es
 * perder el secreto y los nombres, así que se guarda antes de mandar nada, leer no borra nunca, lo que no se entiende se
 * entrega aparte y no se pisa, y una pestaña vieja no pisa lo que guardó otra ni trae de vuelta lo que otra borró.
 *
 * Los 7 días se cuentan con la hora de la red. Uno que nunca entró en la red no tiene ninguna, y queda hasta que la persona lo borra.
 *
 * Cada evento va en su propia clave: así dos pestañas que arman dos eventos no se pisan. Todo es JSON, y un campo que este código
 * no conoce se conserva tal cual, por si lo escribió una versión más nueva.
 */

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** Cuánto se guarda, desde lo último que pasó. Es lo que el evento vive en la red después de su último número. */
export const VIDA_DEL_EVENTO_MS = 7 * 86_400_000;

const PREFIJO = "tinkazo.evento-v3.";
const prefijo = (red: string, cuenta: string): string => `${PREFIJO}${red}.${cuenta}.`;
export const claveGuardada = (e: Pick<EventoV3, "red" | "cuenta" | "clave">): string => `${prefijo(e.red, e.cuenta)}${e.clave}`;

/** El almacén de este navegador, o null si no deja usarlo (una ventana privada, por ejemplo). */
export function almacenDelNavegador(): Almacen | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ leer lo guardado */

type Objeto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const esTexto = (x: unknown): x is string => typeof x === "string";
const esHuella = (x: unknown): boolean => esTexto(x) && /^[0-9a-f]{64}$/.test(x);
/** Un entero sin signo de 64 bits escrito en decimal: una ronda, un número de sala o una hora de la red. */
const esDecimal = (x: unknown): boolean => esTexto(x) && /^(0|[1-9][0-9]{0,19})$/.test(x) && BigInt(x) <= U64_MAX;
const esEntero = (x: unknown, tope = Number.MAX_SAFE_INTEGER): x is number => Number.isSafeInteger(x) && (x as number) >= 0 && (x as number) < tope;
const esListaDe = <T>(x: unknown, es: (y: unknown) => y is T): x is T[] => Array.isArray(x) && x.every(es);
/** Números enteros desde 0, sin repetir y menores que `tope`. */
const sonLineas = (x: unknown, tope?: number): x is number[] => esListaDe(x, (y): y is number => esEntero(y, tope)) && new Set(x).size === x.length;
const siEsta = (x: unknown, es: (y: unknown) => boolean): boolean => x === undefined || es(x);

const esTransaccion = (x: unknown): x is Objeto =>
  esObjeto(x) && esTexto(x.hash) && siEsta(x.sobre, esTexto) && siEsta(x.bloque, (y) => esEntero(y)) && siEsta(x.hora, (y) => esEntero(y));

const esPremio = (x: unknown): x is Objeto & { numero: number } =>
  esObjeto(x) && esEntero(x.numero, MAX_NUMERO + 1) && x.numero >= 1 && esTexto(x.texto) && siEsta(x.aparte, (y) => typeof y === "boolean");

/** La forma de un plan guardado con su pedido. Que sea de este evento lo mira `planDeEsteEvento`. */
const esPlan = (x: unknown): boolean =>
  esObjeto(x) &&
  esEntero(x.tanda) &&
  sonLineas(x.premios) &&
  esListaDe(x.etiquetas, esTexto) &&
  x.etiquetas.length === x.premios.length &&
  esEntero(x.suplentes) &&
  typeof x.conTodos === "boolean" &&
  esListaDe(x.suman, esTexto) &&
  Array.isArray(x.retiran) &&
  x.retiran.every((r) => esObjeto(r) && esEntero(r.linea) && esTexto(r.nombre)) &&
  sonLineas(x.ausencias) &&
  esEntero(x.cantidad) &&
  esHuella(x.huella) &&
  sonLineas(x.afuera) &&
  esObjeto(x.entran) &&
  esObjeto(x.sello);

const esPlazo = (x: unknown): boolean => esEntero(x) && x > 0;

const esPedido = (x: unknown, tandas: number, abierto: boolean): x is Objeto => {
  if (!esObjeto(x) || !esEntero(x.tanda) || !esEntero(x.horaLimite)) return false;
  if (!siEsta(x.hash, esTexto) || !siEsta(x.sobre, esTexto) || !siEsta(x.secuencia, esTexto)) return false;
  if (!siEsta(x.desdeBloque, (y) => esEntero(y)) || !siEsta(x.terminaA, esPlazo) || !siEsta(x.ausencias, (y) => sonLineas(y))) return false;
  // Solo se abre lo que no está abierto, y con su plazo. Lo demás es de un evento que ya se abrió.
  if (x.tipo === "abrir" ? abierto || x.terminaA === undefined : !abierto) return false;
  if (x.tipo === "abrir" || x.tipo === "sellar") return esPlan(x.plan) && (x.plan as Objeto).tanda === x.tanda && x.tanda === tandas + 1;
  return x.tipo === "grabar" || x.tipo === "cerrar";
};

function esTanda(x: unknown, i: number, nombres: readonly string[], desde: number): x is Objeto & { cantidad: number } {
  if (!esObjeto(x) || x.tanda !== i + 1) return false;
  if (!sonLineas(x.premios) || x.premios.length === 0 || !esListaDe(x.etiquetas, esTexto) || x.etiquetas.length !== x.premios.length) return false;
  if (!esEntero(x.suplentes) || typeof x.conTodos !== "boolean" || !esHuella(x.huella) || !esDecimal(x.ronda) || x.ronda === "0") return false;
  if (!esEntero(x.cantidad) || x.cantidad < Math.max(2, desde) || x.cantidad > nombres.length) return false;
  if (!sonLineas(x.retiradas, x.cantidad) || !esTransaccion(x.sello) || !siEsta(x.grabacion, esTransaccion)) return false;
  if (!siEsta(x.semilla, esHuella) || !siEsta(x.firma, esTexto) || typeof x.grabada !== "boolean") return false;
  if (!sonLineas(x.mostrados, x.premios.length) || !sonLineas(x.noEstaban) || (x.declaradas !== null && !sonLineas(x.declaradas))) return false;
  if (x.elegidas === null) return x.semilla === undefined && x.firma === undefined && x.noEstaban.length === 0 && x.mostrados.length === 0;
  if (!sonLineas(x.elegidas, x.cantidad) || x.elegidas.length !== x.premios.length + x.suplentes) return false;
  const salio = { premios: x.premios.length, suplentes: x.suplentes, elegidas: x.elegidas };
  const nombreDe = (linea: number): string => nombres[linea] ?? "";
  // Las ausencias tienen que seguir la regla: las que se tocaron y las que ya se declararon.
  if (x.declaradas !== null) return leerAusencias(salio, nombreDe, x.declaradas) !== null;
  return resolverTanda(salio, nombreDe, x.noEstaban) !== null;
}

/** Lo que lleva declarado un pedido sale de la última tanda, y tiene que seguir la regla de las ausencias. */
function declaraBien(pedido: Objeto, tanda: EventoV3["tandas"][number] | undefined, nombres: readonly string[]): boolean {
  const ausencias = ((pedido.plan as Objeto | undefined)?.ausencias ?? pedido.ausencias ?? []) as readonly number[];
  if (ausencias.length === 0) return true;
  if (!tanda || tanda.elegidas === null) return false;
  return leerAusencias({ premios: tanda.premios.length, suplentes: tanda.suplentes, elegidas: tanda.elegidas }, (linea) => nombres[linea] ?? "", ausencias) !== null;
}

/**
 * Quién salió en cada tanda es lo que da su semilla, y la semilla es la de su firma. Que la firma sea de drand no se mira acá:
 * es una cuenta cara, y la hacen la red al grabar y la página que comprueba.
 */
function salieronDeSuSemilla(e: EventoV3): boolean {
  return e.tandas.every((t) => {
    if (t.elegidas === null || t.semilla === undefined) return t.elegidas === null;
    if (t.firma !== undefined && (!/^[0-9a-f]{96}$/.test(t.firma) || bytesToHex(randomnessOf(t.firma)) !== t.semilla)) return false;
    return elegidasCon(e, t.tanda, t.semilla).join() === t.elegidas.join();
  });
}

/** Lo que se está por sellar es de este evento, y no de otra lista ni de otro momento de la noche. */
function elPlanCuadra(e: EventoV3): boolean {
  const plan = e.pedido?.tipo === "abrir" || e.pedido?.tipo === "sellar" ? e.pedido.plan : undefined;
  return plan === undefined || planDeEsteEvento(e, plan);
}

/** ¿Es un evento que este código puede seguir? Mira la forma, que sus partes no se contradigan y que las cuentas den. */
export function esEvento(x: unknown): x is EventoV3 {
  try {
    return tieneForma(x) && salieronDeSuSemilla(x) && elPlanCuadra(x);
  } catch {
    // Una cuenta que no se puede hacer: más lugares que gente, por ejemplo.
    return false;
  }
}

function tieneForma(x: unknown): x is EventoV3 {
  if (!esObjeto(x) || x.v !== VERSION_DEL_EVENTO || !esEntero(x.revision) || !esEntero(x.creado)) return false;
  if (![x.red, x.cuenta, x.contrato].every(esTexto) || !esHuella(x.clave) || !esHuella(x.secreto)) return false;
  if (!esListaDe(x.aparatos, esTexto) || typeof x.otraVuelta !== "boolean" || !esListaDe(x.llegadas, esTexto)) return false;
  if (!esListaDe(x.programa, esPremio) || new Set(x.programa.map((p) => p.numero)).size !== x.programa.length) return false;
  if (!Array.isArray(x.lista) || !Array.isArray(x.tandas)) return false;
  const nombres: string[] = [];
  let ultima = 1;
  for (const l of x.lista) {
    if (!esObjeto(l) || !esTexto(l.nombre) || !esEntero(l.tanda) || l.tanda < ultima || l.tanda > x.tandas.length) return false;
    ultima = l.tanda;
    nombres.push(l.nombre);
  }
  if (new Set(nombres).size !== nombres.length || !sonLineas(x.retiros, nombres.length)) return false;
  let desde = 0;
  for (const [i, t] of x.tandas.entries()) {
    if (!esTanda(t, i, nombres, desde)) return false;
    // Solo la última puede no tener su número o sus ausencias declaradas.
    if (i < x.tandas.length - 1 && (t.elegidas === null || t.declaradas === null)) return false;
    // La lista de cada tanda son las líneas que entraron hasta ella.
    if (x.lista.filter((l) => (l as { tanda: number }).tanda <= i + 1).length !== t.cantidad) return false;
    desde = t.cantidad;
  }
  if (desde !== nombres.length) return false;
  if (x.pedido !== null && !(esPedido(x.pedido, x.tandas.length, x.apertura !== null) && declaraBien(x.pedido, x.tandas[x.tandas.length - 1], nombres))) return false;
  if (x.cierre !== null && !esTransaccion(x.cierre)) return false;
  if (x.apertura === null) return x.tandas.length === 0;
  // La sala y la hora pueden faltar: el evento se sigue igual, y antes de cerrar se leen de la red (`planDelCierre`).
  return esTransaccion(x.apertura) && esPlazo(x.apertura.terminaA) && siEsta(x.apertura.sala, esDecimal) && siEsta(x.apertura.abiertoA, esDecimal);
}

/**
 * Saca de la apertura la sala o la hora que se guardaron dañadas, como si todavía no se hubieran leído: la red las vuelve a decir, y
 * por eso no se pierde el evento.
 */
function sinLoDanado(x: unknown): unknown {
  if (!esObjeto(x) || !esObjeto(x.apertura)) return x;
  const apertura = Object.fromEntries(Object.entries(x.apertura).filter(([campo, valor]) => (campo !== "sala" && campo !== "abiertoA") || esDecimal(valor)));
  return { ...x, apertura };
}

/** El evento de un texto guardado, o por qué no se puede seguir. Uno de otra versión tenía otras reglas, aunque se parezca. */
function entender(clave: string, texto: string): EventoV3 | PorQueNoSeSigue {
  try {
    const x = sinLoDanado(JSON.parse(texto));
    if (esObjeto(x) && Number.isSafeInteger(x.v) && x.v !== VERSION_DEL_EVENTO) return Number(x.v) > VERSION_DEL_EVENTO ? "mas-nuevo" : "mas-viejo";
    return esEvento(x) && claveGuardada(x) === clave ? x : "no-se-entiende";
  } catch {
    return "no-se-entiende";
  }
}

function leer(almacen: Almacen, clave: string): EventoV3 | null {
  const texto = almacen.getItem(clave);
  const leido = texto === null ? null : entender(clave, texto);
  return typeof leido === "string" ? null : leido;
}

/* ------------------------------------------------------------------- guardar */

/** La última hora que la red dio de este evento, en milisegundos, o null si todavía no dio ninguna. */
function ultimaHoraDeLaRed(e: EventoV3): number | null {
  const ronda = e.tandas[e.tandas.length - 1]?.ronda;
  const horas = [e.apertura?.hora, ...e.tandas.map((t) => t.sello.hora), e.cierre?.hora, ronda === undefined ? undefined : Number(roundTimeOf(BigInt(ronda)))]
    .filter((s): s is number => s !== undefined)
    .map((s) => s * 1000);
  return horas.length > 0 ? Math.max(...horas) : null;
}

/**
 * Cuándo deja de servir, en milisegundos: 7 días después de lo último que pasó. Si algo ya entró en la red, manda la hora de la
 * red: el reloj de este aparato puede haber estado mal al armar el evento. Un pedido que se mandó también cuenta, porque su
 * hora límite solo vale si está cerca de la hora de la red.
 */
export function venceEl(e: EventoV3): number {
  return Math.max(ultimaHoraDeLaRed(e) ?? e.creado, (e.pedido?.horaLimite ?? 0) * 1000) + VIDA_DEL_EVENTO_MS;
}

/**
 * - `sin-lugar`: el navegador no dejó guardar. No se manda nada que dependa de esto.
 * - `otra-pestana`: otra pestaña guardó algo más nuevo de este evento, y viene en `guardado`.
 * - `borrado`: ya se había guardado y no está más, porque se borró desde otra pestaña o se vaciaron los datos del navegador. No
 *   vuelve solo. Si la persona lo quiere seguir, se guarda con `revision` en 0, como uno nuevo.
 * - `no-se-entiende`: hay algo con esa clave que este código no sabe leer, o que es de otra versión. No se pisa.
 * - `incoherente`: lo que se quiso guardar no se podría volver a leer. No se guarda, y queda lo que estaba.
 */
export type Guardado =
  | { readonly ok: true; readonly evento: EventoV3 }
  | { readonly ok: false; readonly motivo: "sin-lugar" | "borrado" | "no-se-entiende" | "incoherente" }
  | { readonly ok: false; readonly motivo: "otra-pestana"; readonly guardado: EventoV3 };

/** El evento con su revisión nueva como se va a escribir, o null si después no se podría leer. */
function escrito(evento: EventoV3): string | null {
  try {
    const texto = JSON.stringify(evento);
    return esEvento(JSON.parse(texto)) ? texto : null;
  } catch {
    return null;
  }
}

/** Guarda sin esperar a las otras pestañas. Es para cuando no se puede esperar, como al cerrar la página: si no, `guardarEvento`. */
export function guardarYa(e: EventoV3, almacen: Almacen | null = almacenDelNavegador()): Guardado {
  if (!almacen) return { ok: false, motivo: "sin-lugar" };
  const evento = { ...e, revision: e.revision + 1 };
  const texto = escrito(evento);
  if (texto === null) return { ok: false, motivo: "incoherente" };
  const clave = claveGuardada(e);
  try {
    if (almacen.getItem(clave) !== null) {
      const guardado = leer(almacen, clave);
      if (guardado === null) return { ok: false, motivo: "no-se-entiende" };
      if (guardado.revision !== e.revision) return { ok: false, motivo: "otra-pestana", guardado };
    } else if (e.revision > 0) {
      return { ok: false, motivo: "borrado" };
    }
    almacen.setItem(clave, texto);
    return { ok: true, evento };
  } catch {
    return { ok: false, motivo: "sin-lugar" };
  }
}

/**
 * Hace algo en el turno de una clave: el que la pide espera a los que la pidieron antes, también desde otra pestaña. Un
 * navegador sin turnos lo hace igual. `hacer` no lanza errores nunca, así que si algo falla es el turno.
 */
async function enSuTurno<T>(clave: string, hacer: () => T): Promise<T> {
  const turnos = typeof navigator === "undefined" ? undefined : (navigator as { readonly locks?: { request?: (clave: string, hacer: () => T) => Promise<T> } }).locks;
  if (typeof turnos?.request !== "function") return hacer();
  try {
    return await turnos.request(clave, hacer);
  } catch {
    return hacer();
  }
}

/**
 * Guarda el evento y devuelve el mismo con su revisión nueva: es el que hay que seguir usando. Mirar la revisión y escribir va
 * en el turno de esta clave, así dos pestañas que guardan a la vez no se pisan.
 */
export const guardarEvento = (e: EventoV3, almacen: Almacen | null = almacenDelNavegador()): Promise<Guardado> =>
  enSuTurno(claveGuardada(e), () => guardarYa(e, almacen));

/* ---------------------------------------------------------- lo que hay guardado */

/**
 * Por qué no se sigue algo guardado:
 * - `mas-nuevo`: lo escribió una versión de la página que esta todavía no conoce. Con la página al día se sigue.
 * - `mas-viejo`: lo escribió una anterior, con otras reglas. Actualizar la página no lo arregla.
 * - `no-se-entiende`: está roto.
 */
export type PorQueNoSeSigue = "mas-nuevo" | "mas-viejo" | "no-se-entiende";

/** Algo guardado que este código no puede seguir. */
export interface Ilegible {
  readonly clave: string;
  readonly motivo: PorQueNoSeSigue;
  /** El texto tal cual, para poder bajarlo. Puede llevar el secreto del evento: no se manda a ningún lado. */
  readonly texto: string;
}

export interface LoGuardado {
  /** El evento que se está haciendo: el más nuevo de `eventos` que no se cerró. */
  readonly vigente: EventoV3 | null;
  /** Los de este contrato que todavía sirven, del más nuevo al más viejo. */
  readonly eventos: readonly EventoV3[];
  /** Los de este contrato que ya vencieron, según la hora que se pasó. Siguen guardados. */
  readonly vencidos: readonly EventoV3[];
  /** Los de otro contrato: no se siguen con este, y se avisa. */
  readonly deOtroContrato: readonly EventoV3[];
  /** Lo que no se puede seguir, con su motivo. No vence solo: sin entenderlo no se sabe si todavía hace falta. */
  readonly ilegibles: readonly Ilegible[];
  /** Se pudo leer todo. Si no, que falte un evento acá no quiere decir que no esté guardado: no se abre otro sin avisar. */
  readonly completo: boolean;
}

export interface DondeSeGuarda {
  readonly red: string;
  readonly cuenta: string;
}

function clavesDe(almacen: Almacen, { red, cuenta }: DondeSeGuarda): string[] {
  return Array.from({ length: almacen.length }, (_, i) => almacen.key(i)).filter((k): k is string => k !== null && k.startsWith(prefijo(red, cuenta)));
}

/**
 * Todo lo guardado de una cuenta en una red. Leer no borra nada: con el reloj del aparato mal puesto, un evento a medias
 * parecería vencido. `ahora` va en milisegundos, y es la hora de la red cuando se la conoce.
 */
export function loGuardado(donde: DondeSeGuarda & { readonly contrato: string }, ahora: number, almacen: Almacen | null = almacenDelNavegador()): LoGuardado {
  const eventos: EventoV3[] = [];
  const vencidos: EventoV3[] = [];
  const deOtroContrato: EventoV3[] = [];
  const ilegibles: Ilegible[] = [];
  let completo = false;
  try {
    for (const clave of almacen ? clavesDe(almacen, donde) : []) {
      const texto = almacen?.getItem(clave) ?? null;
      // Otra pestaña lo borró recién.
      if (texto === null) continue;
      const e = entender(clave, texto);
      if (typeof e === "string") ilegibles.push({ clave, motivo: e, texto });
      else if (e.contrato !== donde.contrato) deOtroContrato.push(e);
      else (venceEl(e) < ahora ? vencidos : eventos).push(e);
    }
    completo = almacen !== null;
  } catch {
    /* el navegador dejó de dar lo guardado: queda lo que se alcanzó a leer */
  }
  for (const lista of [eventos, vencidos, deOtroContrato]) lista.sort((a, b) => b.creado - a.creado);
  return { vigente: eventos.find((e) => e.cierre === null) ?? null, eventos, vencidos, deOtroContrato, ilegibles, completo };
}

/**
 * Borra los eventos vencidos de una cuenta y devuelve cuántos. Es lo único que borra por tiempo, y va aparte de leer. Un evento
 * se borra solo si venció para los dos relojes, en milisegundos: la hora de cierre del último bloque de la red y la del aparato. Sin
 * la hora de la red no se llama. Uno que no tiene ninguna hora de la red no se borra: lo único que se sabe de él es lo que dijo el
 * reloj del aparato al armarlo, que pudo estar mal. Ese lo borra la persona (`borrarGuardado`).
 */
export async function limpiarVencidos(
  donde: DondeSeGuarda,
  hora: { readonly deLaRed: number; readonly delAparato: number },
  almacen: Almacen | null = almacenDelNavegador(),
): Promise<number> {
  if (!almacen) return 0;
  const ahora = Math.min(hora.deLaRed, hora.delAparato);
  // Se lee y se borra en el mismo turno: otra pestaña lo puede estar guardando.
  const borrarSiVencio = (clave: string): boolean => {
    try {
      const e = leer(almacen, clave);
      if (e === null || ultimaHoraDeLaRed(e) === null || !(venceEl(e) < ahora)) return false;
      almacen.removeItem(clave);
      return true;
    } catch {
      return false;
    }
  };
  let claves: string[] = [];
  try {
    claves = clavesDe(almacen, donde);
  } catch {
    /* sin almacén no hay nada que borrar */
  }
  let borrados = 0;
  for (const clave of claves) if (await enSuTurno(clave, () => borrarSiVencio(clave))) borrados++;
  return borrados;
}

/** Lo que hay guardado de un evento ahora mismo, o null si no está o no se entiende. */
export function releerEvento(e: Pick<EventoV3, "red" | "cuenta" | "clave">, almacen: Almacen | null = almacenDelNavegador()): EventoV3 | null {
  try {
    return almacen === null ? null : leer(almacen, claveGuardada(e));
  } catch {
    return null;
  }
}

/** Olvida algo guardado, por su clave: un evento (`claveGuardada`) o algo que no se entiende. Lo pide la persona. */
export async function borrarGuardado(clave: string, almacen: Almacen | null = almacenDelNavegador()): Promise<void> {
  if (!clave.startsWith(PREFIJO)) return;
  await enSuTurno(clave, () => {
    try {
      almacen?.removeItem(clave);
    } catch {
      /* sin almacén no hay nada que borrar */
    }
  });
}
