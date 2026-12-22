import { roundTimeOf } from "../protocol/v3";
import { VERSION_DEL_EVENTO, type EventoV3 } from "./estado";
import { leerAusencias, resolverTanda } from "./personas";

/**
 * El evento guardado en este navegador: en `localStorage`, por red y por cuenta, durante 7 días. Perderlo a mitad de la noche es
 * perder el secreto y los nombres, así que se guarda antes de mandar nada, no se borra nada que no se entienda, y una pestaña
 * vieja no pisa lo que guardó otra.
 *
 * Cada evento va en su propia clave: así dos pestañas que arman dos eventos no se pisan. Todo es JSON, y un campo que este código
 * no conoce se conserva tal cual, por si lo escribió una versión más nueva.
 */

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** Cuánto se guarda, desde lo último que pasó. Es lo que el evento vive en la red después de su último número. */
export const VIDA_DEL_EVENTO_MS = 7 * 86_400_000;

const prefijo = (red: string, cuenta: string): string => `tinkazo.evento-v3.${red}.${cuenta}.`;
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
const esDecimal = (x: unknown): boolean => esTexto(x) && /^(0|[1-9][0-9]{0,19})$/.test(x);
const esEntero = (x: unknown, tope = Number.MAX_SAFE_INTEGER): x is number => Number.isSafeInteger(x) && (x as number) >= 0 && (x as number) < tope;
const esListaDe = <T>(x: unknown, es: (y: unknown) => y is T): x is T[] => Array.isArray(x) && x.every(es);
/** Números enteros desde 0, sin repetir y menores que `tope`. */
const sonLineas = (x: unknown, tope?: number): x is number[] => esListaDe(x, (y): y is number => esEntero(y, tope)) && new Set(x).size === x.length;
const siEsta = (x: unknown, es: (y: unknown) => boolean): boolean => x === undefined || es(x);

const esTransaccion = (x: unknown): x is Objeto =>
  esObjeto(x) && esTexto(x.hash) && siEsta(x.sobre, esTexto) && siEsta(x.bloque, (y) => esEntero(y)) && siEsta(x.hora, (y) => esEntero(y));

const esPremio = (x: unknown): x is Objeto & { numero: number } =>
  esObjeto(x) && esEntero(x.numero) && x.numero >= 1 && esTexto(x.texto) && siEsta(x.aparte, (y) => typeof y === "boolean");

/** La forma de un plan guardado con su pedido. Los argumentos del sello los vuelve a mirar el protocolo al mandarlos. */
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

const esPedido = (x: unknown, tandas: number): boolean => {
  if (!esObjeto(x) || !esEntero(x.tanda) || !esEntero(x.horaLimite)) return false;
  if (!siEsta(x.hash, esTexto) || !siEsta(x.sobre, esTexto) || !siEsta(x.secuencia, esTexto)) return false;
  if (!siEsta(x.desdeBloque, (y) => esEntero(y)) || !siEsta(x.terminaA, (y) => esEntero(y)) || !siEsta(x.ausencias, (y) => sonLineas(y))) return false;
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
  if (x.elegidas === null) return x.noEstaban.length === 0 && x.mostrados.length === 0;
  if (!sonLineas(x.elegidas, x.cantidad) || x.elegidas.length !== x.premios.length + x.suplentes) return false;
  const salio = { premios: x.premios.length, suplentes: x.suplentes, elegidas: x.elegidas };
  const nombreDe = (linea: number): string => nombres[linea] ?? "";
  // Las ausencias tienen que seguir la regla: las que se tocaron y las que ya se declararon.
  if (x.declaradas !== null) return leerAusencias(salio, nombreDe, x.declaradas) !== null;
  return resolverTanda(salio, nombreDe, x.noEstaban) !== null;
}

/** ¿Es un evento que este código puede seguir? Mira la forma y que sus partes no se contradigan. */
export function esEvento(x: unknown): x is EventoV3 {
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
  if (x.pedido !== null && !esPedido(x.pedido, x.tandas.length)) return false;
  if (x.cierre !== null && !esTransaccion(x.cierre)) return false;
  if (x.apertura === null) return x.tandas.length === 0;
  return esTransaccion(x.apertura) && esEntero(x.apertura.terminaA) && siEsta(x.apertura.sala, esDecimal);
}

function leer(almacen: Almacen, clave: string): EventoV3 | null {
  try {
    const texto = almacen.getItem(clave);
    const x: unknown = texto === null ? null : JSON.parse(texto);
    return esEvento(x) && claveGuardada(x) === clave ? x : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------- guardar */

/** Cuándo deja de servir, en milisegundos: 7 días después de lo último que pasó. */
export function venceEl(e: EventoV3): number {
  const ronda = e.tandas[e.tandas.length - 1]?.ronda;
  // La hora de una ronda no depende del reloj de este aparato, que puede haber estado mal al armar el evento.
  const ultimoNumero = ronda === undefined ? 0 : Number(roundTimeOf(BigInt(ronda))) * 1000;
  return Math.max(e.creado, ultimoNumero, (e.pedido?.horaLimite ?? 0) * 1000) + VIDA_DEL_EVENTO_MS;
}

/**
 * - `sin-lugar`: el navegador no dejó guardar. No se manda nada que dependa de esto.
 * - `otra-pestana`: otra pestaña guardó algo más nuevo de este evento, y viene en `guardado`.
 * - `no-se-entiende`: hay algo con esa clave que este código no sabe leer. No se pisa.
 */
export type Guardado =
  | { readonly ok: true; readonly evento: EventoV3 }
  | { readonly ok: false; readonly motivo: "sin-lugar" | "no-se-entiende" }
  | { readonly ok: false; readonly motivo: "otra-pestana"; readonly guardado: EventoV3 };

/** Guarda el evento y devuelve el mismo con su revisión nueva: es el que hay que seguir usando. */
export function guardarEvento(e: EventoV3, almacen: Almacen | null = almacenDelNavegador()): Guardado {
  if (!almacen) return { ok: false, motivo: "sin-lugar" };
  const clave = claveGuardada(e);
  try {
    if (almacen.getItem(clave) !== null) {
      const guardado = leer(almacen, clave);
      if (guardado === null) return { ok: false, motivo: "no-se-entiende" };
      if (guardado.revision !== e.revision) return { ok: false, motivo: "otra-pestana", guardado };
    }
    const evento = { ...e, revision: e.revision + 1 };
    almacen.setItem(clave, JSON.stringify(evento));
    return { ok: true, evento };
  } catch {
    return { ok: false, motivo: "sin-lugar" };
  }
}

/** Los eventos de una cuenta en una red, del más nuevo al más viejo. Los que ya vencieron se borran acá. `ahora` va en milisegundos. */
export function eventosGuardados(red: string, cuenta: string, ahora: number, almacen: Almacen | null = almacenDelNavegador()): EventoV3[] {
  if (!almacen) return [];
  try {
    const claves = Array.from({ length: almacen.length }, (_, i) => almacen.key(i)).filter((k): k is string => k !== null && k.startsWith(prefijo(red, cuenta)));
    const eventos: EventoV3[] = [];
    for (const clave of claves) {
      const e = leer(almacen, clave);
      if (e === null) continue;
      if (venceEl(e) < ahora) almacen.removeItem(clave);
      else eventos.push(e);
    }
    return eventos.sort((a, b) => b.creado - a.creado);
  } catch {
    return [];
  }
}

/** El evento que se está haciendo: el más nuevo que no se cerró. */
export const eventoVigente = (red: string, cuenta: string, ahora: number, almacen: Almacen | null = almacenDelNavegador()): EventoV3 | null =>
  eventosGuardados(red, cuenta, ahora, almacen).find((e) => e.cierre === null) ?? null;

/** Lo que hay guardado de un evento ahora mismo, o null si no está o no se entiende. */
export const releerEvento = (e: Pick<EventoV3, "red" | "cuenta" | "clave">, almacen: Almacen | null = almacenDelNavegador()): EventoV3 | null =>
  almacen === null ? null : leer(almacen, claveGuardada(e));

/** Olvida un evento de este navegador. */
export function borrarEvento(e: Pick<EventoV3, "red" | "cuenta" | "clave">, almacen: Almacen | null = almacenDelNavegador()): void {
  try {
    almacen?.removeItem(claveGuardada(e));
  } catch {
    /* sin almacén no hay nada que borrar */
  }
}
