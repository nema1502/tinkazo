/**
 * El sello con la llave que pudo haber salido, guardado en este aparato (paquete F). Nunca dos sellos de la misma lista: el
 * portero no repite un pedido por su nonce y por su intención, pero la intención lleva la ronda, y otro toque es otra ronda.
 * Lo que lo impide es esto: la entrada firmada se guarda ANTES de mandarla, y el toque siguiente de esa misma lista con esa
 * misma cuenta pregunta por la ruta 9 antes de pedir ningún desbloqueo. Si el sello no entró ni puede entrar, se olvida y
 * recién ahí se puede sellar con otra firma. Si la firma sigue viva, se reenvía la MISMA.
 *
 * Por red, en `tinkazo.llave.<red>.pendiente`: la cuenta (C), la huella de la lista, lo que se selló, la ronda, el nonce, el
 * vencimiento y la entrada firmada en XDR (todo dato que la red ve de todos modos al mandarla). Ni nombres, ni sesión. Hasta 8
 * por red, y cada uno vive 30 horas: más que el día en que el portero decide un sello ajeno sin número (`sin-resolver.ts`).
 *
 * Con dos pestañas: el sello se guarda recién después del desbloqueo, así que mientras una pestaña espera la huella la otra no
 * vería nada. Por eso el toque deja antes, sin esperar nada, una marca de que esa cuenta está firmando esa lista
 * (`tinkazo.llave.<red>.firmando`: la cuenta, la huella, la hora y el id de la pestaña que la puso, nada más). Otra pestaña que
 * la ve no firma: dice que todavía no se sabe. La propia no se cuenta: la pestaña que se recarga en medio del desbloqueo suelta
 * las suyas al volver (si su sello alcanzó a guardarse, el toque siguiente pregunta por él), y al irse (`pagehide`). La marca se
 * va al guardar el sello o al terminar el desbloqueo sin firma, y si nada la suelta, a los 2 minutos. Y un sello guardado nunca
 * pisa a otro vivo de la misma lista con otro nonce: quedan los dos, y se pregunta por cada uno.
 *
 * En un navegador que usan varias personas, el sello guardado y la marca dicen de quién son (`dueno.ts`). Lo de otra persona no
 * frena a quien está adentro ni se pregunta, se reenvía o se anota a su nombre. Lo que no lo dice (de antes) cuenta para todas.
 */
import type { SelloFirmado } from "./desbloqueo";
import { esDeOtra, esMarca } from "./dueno";
import { almacenEnUso, type AlmacenLocal } from "./estado";
import type { NombreDeRed } from "./red-base";
import { CLAVE_DE_LA_PESTANA, VIDA_DE_LA_MARCA_MS, VIDA_DEL_PENDIENTE_MS, claveDeLaMarca, claveDelPendiente, esFilaDeMarca, esFilaDePendiente } from "./sin-resolver";

export { CLAVE_DE_LA_PESTANA, VIDA_DE_LA_MARCA_MS, VIDA_DEL_PENDIENTE_MS } from "./sin-resolver";

export interface SelloPendiente extends SelloFirmado {
  /** La huella de la lista, en hex. */
  huella: string;
  cantidad: number;
  ganadores: number;
  meta: string;
  /**
   * El premio como lo escribió la persona (puede estar vacío): lo que se anota y vuelve al campo con un sello retomado. La meta
   * es lo que se selló (recortado, o el nombre de siempre con el premio vacío) y sirve para buscar el sello en la red.
   */
  premio?: string;
  /** Cuándo se guardó, en milisegundos. */
  desde: number;
  /** De quién es (`marcaPara` de `dueno.ts`). */
  dueno?: string;
}

export const MAX_PENDIENTES = 8;
const clave = (red: NombreDeRed): string => claveDelPendiente(red);

/**
 * Una fila guardada, si tiene la forma de un sello pendiente. La regla es la de `sin-resolver.ts` (`esFilaDePendiente`), la
 * misma con que el botón mira si a una lista le quedó algo sin resolver sin el módulo: lo que acá se descarta, allá no traba.
 */
function valido(x: unknown): SelloPendiente | null {
  if (!esFilaDePendiente(x)) return null;
  const o = x as Record<string, unknown>;
  return {
    cuenta: o.cuenta as string,
    huella: o.huella as string,
    cantidad: o.cantidad as number,
    ganadores: o.ganadores as number,
    meta: o.meta as string,
    ronda: o.ronda as number,
    nonce: o.nonce as string,
    vence: o.vence as number,
    func: o.func as string,
    auth: o.auth as string,
    desde: o.desde as number,
    ...(typeof o.premio === "string" ? { premio: o.premio } : {}),
    ...(typeof o.evento === "string" ? { evento: o.evento } : {}),
    ...(esMarca(o.dueno) ? { dueno: o.dueno } : {}),
  };
}

function leer(red: NombreDeRed, almacen: AlmacenLocal | null): SelloPendiente[] {
  try {
    const texto = almacen?.getItem(clave(red));
    if (!texto) return [];
    const lista: unknown = JSON.parse(texto);
    return Array.isArray(lista) ? lista.map(valido).filter((p): p is SelloPendiente => p !== null) : [];
  } catch {
    return [];
  }
}

function escribir(red: NombreDeRed, lista: readonly SelloPendiente[], almacen: AlmacenLocal | null): boolean {
  try {
    if (!almacen) return false;
    if (lista.length) almacen.setItem(clave(red), JSON.stringify(lista));
    else almacen.removeItem(clave(red));
    return true;
  } catch {
    return false;
  }
}

/**
 * Guarda el sello antes de mandarlo. Reemplaza solo al mismo (la misma cuenta y el mismo nonce): otro vivo de la misma lista,
 * con otro nonce (otra pestaña), se queda, y el toque siguiente pregunta por los dos antes de firmar nada. Dice si se pudo
 * escribir.
 */
export function guardarPendiente(red: NombreDeRed, p: SelloPendiente, ahora: number, almacen?: AlmacenLocal | null): boolean {
  const a = almacenEnUso(almacen);
  if (!valido(p)) return false;
  const otros = leer(red, a).filter((x) => ahora - x.desde < VIDA_DEL_PENDIENTE_MS && !(x.cuenta === p.cuenta && x.nonce === p.nonce));
  return escribir(red, [...otros, p].slice(-MAX_PENDIENTES), a);
}

/** El sello pendiente de esta cuenta y esta lista, si hay uno vivo (el más viejo primero). Los vencidos se borran. */
export function pendienteDe(red: NombreDeRed, cuenta: string, huella: string, ahora: number, almacen?: AlmacenLocal | null): SelloPendiente | null {
  const a = almacenEnUso(almacen);
  const todos = leer(red, a);
  const vivos = todos.filter((x) => ahora - x.desde < VIDA_DEL_PENDIENTE_MS && x.desde - ahora < VIDA_DEL_PENDIENTE_MS);
  if (vivos.length !== todos.length) escribir(red, vivos, a);
  return vivos.find((x) => x.cuenta === cuenta && x.huella === huella) ?? null;
}

/**
 * Un sello guardado vivo de esta lista, de cualquier cuenta (el más viejo primero): lo que pregunta el toque aunque la cuenta
 * de este aparato ya no esté (se olvidó, o se marcó perdida desde otro aparato). Con `persona`, sin los de otra persona.
 */
export function pendienteDeLaLista(red: NombreDeRed, huella: string, ahora: number, almacen?: AlmacenLocal | null, persona: string | null = null): SelloPendiente | null {
  const a = almacenEnUso(almacen);
  return leer(red, a).find((x) => x.huella === huella && ahora - x.desde < VIDA_DEL_PENDIENTE_MS && x.desde - ahora < VIDA_DEL_PENDIENTE_MS && !esDeOtra(x.dueno, persona)) ?? null;
}

/**
 * El sello guardado vivo de esta cuenta con este nonce, o null. Dice si una entrada firmada llegó a guardarse antes de mandarla
 * (pudo salir): la de otra pestaña que llegó primero no se guarda (`antesDeMandar` la frena antes), y esa no se busca en la red.
 */
export function pendienteConNonce(red: NombreDeRed, cuenta: string, nonce: string, ahora: number, almacen?: AlmacenLocal | null): SelloPendiente | null {
  const a = almacenEnUso(almacen);
  return leer(red, a).find((x) => x.cuenta === cuenta && x.nonce === nonce && ahora - x.desde < VIDA_DEL_PENDIENTE_MS && x.desde - ahora < VIDA_DEL_PENDIENTE_MS) ?? null;
}

/** Si hay otro sello guardado vivo de esta cuenta y esta lista con otro nonce (otra pestaña llegó primero). */
export function otroPendienteVivo(red: NombreDeRed, cuenta: string, huella: string, nonce: string, ahora: number, almacen?: AlmacenLocal | null): boolean {
  const a = almacenEnUso(almacen);
  return leer(red, a).some((x) => x.cuenta === cuenta && x.huella === huella && x.nonce !== nonce && ahora - x.desde < VIDA_DEL_PENDIENTE_MS && x.desde - ahora < VIDA_DEL_PENDIENTE_MS);
}

/** Olvida el sello pendiente de esa cuenta con ese nonce (ya se sabe en qué quedó). */
export function olvidarPendiente(red: NombreDeRed, cuenta: string, nonce: string, almacen?: AlmacenLocal | null): void {
  const a = almacenEnUso(almacen);
  const todos = leer(red, a);
  const quedan = todos.filter((x) => !(x.cuenta === cuenta && x.nonce === nonce));
  if (quedan.length !== todos.length) escribir(red, quedan, a);
}

/* ------------------------------------------------ la marca de firmando (dos pestañas) */

interface Marca {
  cuenta: string;
  huella: string;
  desde: number;
  /** El id de la pestaña que la puso (`idDeLaPestana`). Una marca sin él (de antes) es de otra. */
  pestana: string;
  /** Quién estaba adentro (`marcaPara` de `dueno.ts`). */
  dueno?: string;
}

function leerMarcas(red: NombreDeRed, almacen: AlmacenLocal | null): Marca[] {
  try {
    const texto = almacen?.getItem(claveDeLaMarca(red));
    if (!texto) return [];
    const lista: unknown = JSON.parse(texto);
    if (!Array.isArray(lista)) return [];
    // La forma de `sin-resolver.ts` (`esFilaDeMarca`): la misma con que el botón la mira sin el módulo.
    return lista.filter((x): x is Marca => esFilaDeMarca(x)).map((m) => ({ cuenta: m.cuenta, huella: m.huella, desde: m.desde, pestana: typeof m.pestana === "string" ? m.pestana : "", ...(esMarca(m.dueno) ? { dueno: m.dueno } : {}) }));
  } catch {
    return [];
  }
}

function escribirMarcas(red: NombreDeRed, marcas: readonly Marca[], almacen: AlmacenLocal | null): void {
  try {
    if (!almacen) return;
    if (marcas.length) almacen.setItem(claveDeLaMarca(red), JSON.stringify(marcas));
    else almacen.removeItem(claveDeLaMarca(red));
  } catch {
    /* sin almacén: la marca no está, y el sello guardado sigue cuidando lo demás */
  }
}

const vivaLaMarca = (m: Marca, ahora: number): boolean => ahora - m.desde < VIDA_DE_LA_MARCA_MS && m.desde - ahora < VIDA_DE_LA_MARCA_MS;

/**
 * Si otra pestaña está firmando esta lista ahora mismo (su marca está viva). Con `cuenta`, solo la de esa cuenta. La marca de
 * esta pestaña (`pestana`) no cuenta, y con `persona`, tampoco la de otra persona.
 */
export function firmandoEnOtraPestana(red: NombreDeRed, cuenta: string | null, huella: string, ahora: number, almacen: AlmacenLocal | null | undefined, pestana: string, persona: string | null = null): boolean {
  return leerMarcas(red, almacenEnUso(almacen)).some((m) => (cuenta === null || m.cuenta === cuenta) && m.huella === huella && m.pestana !== pestana && vivaLaMarca(m, ahora) && !esDeOtra(m.dueno, persona));
}

/**
 * Deja la marca de esta pestaña: esta cuenta está firmando esta lista. Sincrónico: va antes del pedido del desbloqueo. Las de
 * otras pestañas quedan como estaban.
 */
export function marcarFirmando(red: NombreDeRed, cuenta: string, huella: string, ahora: number, almacen: AlmacenLocal | null | undefined, pestana: string, dueno?: string): void {
  const a = almacenEnUso(almacen);
  const otras = leerMarcas(red, a).filter((m) => vivaLaMarca(m, ahora) && !(m.cuenta === cuenta && m.huella === huella && m.pestana === pestana));
  escribirMarcas(red, [...otras, { cuenta, huella, desde: ahora, pestana, ...(dueno ? { dueno } : {}) }].slice(-MAX_PENDIENTES), a);
}

/** Saca la marca de esta pestaña para esta cuenta y esta lista (el sello ya quedó guardado, o el toque terminó). */
export function soltarFirmando(red: NombreDeRed, cuenta: string, huella: string, almacen: AlmacenLocal | null | undefined, pestana: string): void {
  const a = almacenEnUso(almacen);
  const todas = leerMarcas(red, a);
  const quedan = todas.filter((m) => !(m.cuenta === cuenta && m.huella === huella && m.pestana === pestana));
  if (quedan.length !== todas.length) escribirMarcas(red, quedan, a);
}

/**
 * Saca todas las marcas de esta pestaña: al cargar (las que quedaron de una recarga en medio del desbloqueo: si su sello alcanzó a
 * guardarse, el toque siguiente pregunta por él, y si no, no salió nada) y al irse de la página (`pagehide`).
 */
export function soltarMarcasDeLaPestana(red: NombreDeRed, pestana: string, almacen?: AlmacenLocal | null): void {
  const a = almacenEnUso(almacen);
  const todas = leerMarcas(red, a);
  const quedan = todas.filter((m) => m.pestana !== pestana);
  if (quedan.length !== todas.length) escribirMarcas(red, quedan, a);
}

/** El id de esta pestaña: el que ya tiene, o uno nuevo al azar. Sin almacén de la pestaña, uno para esta página. */
export function idDeLaPestana(pestana: AlmacenLocal | null, azar: () => string): string {
  try {
    const hay = pestana?.getItem(CLAVE_DE_LA_PESTANA);
    if (hay && /^[0-9a-z-]{8,64}$/u.test(hay)) return hay;
    const nuevo = azar();
    pestana?.setItem(CLAVE_DE_LA_PESTANA, nuevo);
    return nuevo;
  } catch {
    return azar();
  }
}
