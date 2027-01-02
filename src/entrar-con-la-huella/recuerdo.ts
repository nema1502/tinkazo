/**
 * Lo que este navegador recuerda para entrar con la huella, por red: qué llaves abren acá, sin nombre ni de quién son, y cuántas veces
 * seguidas se les dijo que no. Importa solo las claves, para probarlo con almacenes de mentira. Nunca lanza.
 *
 * - Una llave se anota al entrar con ella, y cuando la sesión de ahora pasó por Google y el servicio dice que la de este aparato está activa.
 * - Se borra si el servicio contesta que no abre o que se sacó. Salir no la borra: después de salir es cuando hace falta.
 * - Dos visitas seguidas que no y esa llave no se ofrece por 30 días. Si no hay ninguna anotada, lo que se deja de pedir es el modo callado.
 *   Dicho que no, en esa pestaña no se ofrece más.
 * - Entrar con una llave vuelve todo a cero. Leer el estado de la cuenta, que pasa muchas veces por visita, solo suma las que faltan: lo que
 *   se dijo que no de las otras queda como estaba.
 * - Si el servicio pidió pasar una vez por Google, esa llave se recuerda en la pestaña. Cuando entra con Google y su cuenta dice que es
 *   suya y está activa, queda anotada: la próxima entra directo. En la cuenta de otra persona no se anota nada. Lo que firmó queda también en
 *   la pestaña, y se manda una sola vez con la sesión de ese Google (`confirmar.ts`).
 * - Si el servicio dice que una llave ya no abre sola (se copia a otros aparatos, y su persona cerró todas las sesiones), se recuerda y acá no se
 *   ofrece nunca más: se entra con Google. Preparar este aparato otra vez le da una llave nueva, que sí se anota.
 * - Si el servicio no atiende la ruta (apagado, o con el freno puesto), se recuerda hasta que vuelva: Tu cuenta no dice que acá se entra así.
 */
import { CLAVE_DEL_NO, NOES_SEGUIDOS, SILENCIO_MS, claveDeLaHuella } from "./bandera";

export { CLAVE_DEL_NO, NOES_SEGUIDOS, SILENCIO_MS, claveDeLaHuella };
export type RedDeLaHuella = "mainnet" | "testnet";

/** En la pestaña: la llave que pidió pasar una vez por Google. */
export const claveDeLaQueFalta = (red: RedDeLaHuella): string => `tinkazo.ingreso.huella-falta.${red}`;
/** En la pestaña: lo que firmó, para mandarlo con la sesión de ese Google. */
export const claveDeLoFirmado = (red: RedDeLaHuella): string => `tinkazo.ingreso.huella-firmado.${red}`;
/** En la pestaña: cuándo se entró con la huella. */
export const CLAVE_DE_CUANDO = "tinkazo.ingreso.huella-entro";
/** En la pestaña: el próximo Entrar va derecho a los tres botones. */
export const CLAVE_DEL_SALTO = "tinkazo.ingreso.huella-salto";

export const MAX_LLAVES = 5;
/** Salir antes de esto, después de entrar con la huella, es haber entrado sin querer a la cuenta de otra persona. */
export const SIN_QUERER_MS = 2 * 60 * 1000;

interface Noes {
  /** Cuántas veces seguidas se le dijo que no. */
  no: number;
  /** Cuándo fue la última. */
  desde: number;
}
interface LlaveAnotada extends Noes {
  id: string;
  /** Ya no abre sola: siempre pide Google. */
  pide?: true;
}
interface Recuerdo {
  llaves: LlaveAnotada[];
  callado: Noes;
  /** La sesión de ahora pasó por Google desde que existe esto. */
  google: boolean;
  /** La última vez, el servicio no atendía. */
  fuera: boolean;
}

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const delNavegador = (): Almacen | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};
const deLaPestana = (): Almacen | null => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};
function poner(a: Almacen | null, k: string, v: string | null): void {
  try {
    if (v === null) a?.removeItem(k);
    else a?.setItem(k, v);
  } catch {
    /* sin almacén no se recuerda */
  }
}
function sacar(a: Almacen | null, k: string): string | null {
  try {
    return a?.getItem(k) ?? null;
  } catch {
    return null;
  }
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const noesDe = (x: unknown): Noes => {
  const o = esObjeto(x) ? x : {};
  return typeof o.no === "number" && Number.isSafeInteger(o.no) && o.no > 0 && typeof o.desde === "number" && Number.isSafeInteger(o.desde) ? { no: o.no, desde: o.desde } : { no: 0, desde: 0 };
};

function leer(red: RedDeLaHuella): Recuerdo {
  let o: unknown = null;
  try {
    o = JSON.parse(sacar(delNavegador(), claveDeLaHuella(red)) ?? "null");
  } catch {
    o = null;
  }
  const r = esObjeto(o) ? o : {};
  const llaves = (Array.isArray(r.llaves) ? r.llaves : []).flatMap((x: unknown) => (esObjeto(x) && typeof x.id === "string" && /^[A-Za-z0-9_-]{2,1364}$/.test(x.id) ? [{ id: x.id, ...noesDe(x), ...(x.pide === true ? { pide: true as const } : {}) }] : []));
  return { llaves: llaves.slice(0, MAX_LLAVES), callado: noesDe(r.callado), google: r.google === true, fuera: r.fuera === true };
}
const escribir = (red: RedDeLaHuella, r: Recuerdo): void => poner(delNavegador(), claveDeLaHuella(red), JSON.stringify(r));

const callada = (x: Noes, ahora: number): boolean => x.no >= NOES_SEGUIDOS && x.desde <= ahora && ahora - x.desde < SILENCIO_MS;

export const estaAnotada = (red: RedDeLaHuella, id: string): boolean => leer(red).llaves.some((l) => l.id === id);

/** Las llaves que se pueden ofrecer, o `callado` si no hay ninguna anotada y se puede preguntar así, o null si se dijo que no a todo. */
export function queOfrecer(red: RedDeLaHuella, ahora: number): string[] | "callado" | null {
  const r = leer(red);
  if (r.llaves.length === 0) return callada(r.callado, ahora) ? null : "callado";
  const van = r.llaves.filter((l) => !l.pide && !callada(l, ahora)).map((l) => l.id);
  return van.length > 0 ? van : null;
}

/** Entró con ellas: se anotan, las nuevas primero, y todo vuelve a cero. */
export function anotarLlaves(red: RedDeLaHuella, ids: readonly string[]): void {
  const r = leer(red);
  const todas = [...new Set([...ids, ...r.llaves.map((l) => l.id)])].slice(0, MAX_LLAVES);
  const pide = (id: string): boolean => !ids.includes(id) && r.llaves.some((l) => l.id === id && l.pide);
  escribir(red, { ...r, llaves: todas.map((id) => ({ id, no: 0, desde: 0, ...(pide(id) ? { pide: true as const } : {}) })), callado: { no: 0, desde: 0 } });
  poner(deLaPestana(), CLAVE_DEL_NO, null);
}

/** La llave es buena y falta pasar una vez por Google: se recuerda, y en esta pestaña no se ofrece más hasta entonces. */
export function anotarQueFaltaGoogle(red: RedDeLaHuella, id: string): void {
  poner(deLaPestana(), claveDeLaQueFalta(red), id);
  poner(deLaPestana(), CLAVE_DEL_NO, "1");
}

/** El servicio dijo que esta llave ya no abre sola: acá no se ofrece más. */
export function anotarQueSiemprePide(red: RedDeLaHuella, id: string): void {
  const r = leer(red);
  escribir(red, { ...r, llaves: [...r.llaves.filter((l) => l.id !== id), { id, no: 0, desde: 0, pide: true as const }].slice(-MAX_LLAVES) });
}

/** Lo que firmó esa llave, hasta que pase por Google. */
export const guardarLoFirmado = (red: RedDeLaHuella, pedido: string): void => poner(deLaPestana(), claveDeLoFirmado(red), pedido);
/** Lo entrega una sola vez. */
export function tomarLoFirmado(red: RedDeLaHuella): string | null {
  const pedido = sacar(deLaPestana(), claveDeLoFirmado(red));
  if (pedido !== null) poner(deLaPestana(), claveDeLoFirmado(red), null);
  return pedido;
}

/** Si el servicio atiende la ruta. Escribe solo si cambió. */
export function anotarSiAtiende(red: RedDeLaHuella, atiende: boolean): void {
  const r = leer(red);
  if (r.fuera === atiende) escribir(red, { ...r, fuera: !atiende });
}

/**
 * Lo que dice la cuenta de quien pasó por Google: `deAca`, sus llaves activas de este aparato, y `suyas`, todas las activas. Suma las de acá y
 * la que pidió ese Google, si es suya, sin tocar las que ya estaban. Con algo nuevo para ofrecer, el no de esta pestaña deja de valer.
 */
export function sumarLlaves(red: RedDeLaHuella, deAca: readonly string[], suyas: readonly string[]): void {
  const falta = sacar(deLaPestana(), claveDeLaQueFalta(red));
  if (falta !== null) poner(deLaPestana(), claveDeLaQueFalta(red), null);
  const cumplio = falta !== null && suyas.includes(falta);
  const r = leer(red);
  const nuevas = [...new Set(cumplio ? [falta, ...deAca] : deAca)].filter((id) => !r.llaves.some((l) => l.id === id));
  if (nuevas.length > 0) escribir(red, { ...r, llaves: [...nuevas.map((id) => ({ id, no: 0, desde: 0 })), ...r.llaves].slice(0, MAX_LLAVES) });
  if (nuevas.length > 0 || cumplio) poner(deLaPestana(), CLAVE_DEL_NO, null);
}

/** Dijo que no a lo que se le ofreció (`queOfrecer`): en esta pestaña no se ofrece más. */
export function anotarElNo(red: RedDeLaHuella, ofrecidas: readonly string[] | "callado", ahora: number): void {
  const r = leer(red);
  const uno = (x: Noes): Noes => ({ no: (x.no > 0 && ahora - x.desde >= SILENCIO_MS ? 0 : x.no) + 1, desde: ahora });
  escribir(red, ofrecidas === "callado" ? { ...r, callado: uno(r.callado) } : { ...r, llaves: r.llaves.map((l) => (ofrecidas.includes(l.id) ? { ...l, ...uno(l) } : l)) });
  poner(deLaPestana(), CLAVE_DEL_NO, "1");
}

/** El servicio dijo que esta llave no abre, o que se sacó: se olvida, y cuenta como un no. */
export function olvidarLaLlave(red: RedDeLaHuella, id: string, ofrecidas: readonly string[] | "callado", ahora: number): void {
  anotarElNo(red, ofrecidas === "callado" ? "callado" : [], ahora);
  const r = leer(red);
  escribir(red, { ...r, llaves: r.llaves.filter((l) => l.id !== id) });
}

/** En esta pestaña ya se dijo que no. */
export const seDijoQueNo = (): boolean => sacar(deLaPestana(), CLAVE_DEL_NO) !== null;

/** Entró una persona: con la huella (`ahora`), con Google o con su correo, que no pasa por Google. */
export function anotarLaEntrada(red: RedDeLaHuella, con: "key" | "google" | "email", ahora: number): void {
  const r = leer(red);
  if (r.google !== (con === "google")) escribir(red, { ...r, google: con === "google" });
  poner(deLaPestana(), CLAVE_DE_CUANDO, con === "key" ? String(ahora) : null);
}

/** Si la sesión de ahora pasó por Google desde que existe esto: recién ahí su llave abre. */
export const pasoPorGoogle = (red: RedDeLaHuella): boolean => leer(red).google;

/** Salió. Si acababa de entrar con la única llave que se le puede ofrecer, pudo ser la de otra persona: el próximo Entrar de esta pestaña no la ofrece. */
export function alSalir(ahora: number): void {
  const entro = Number(sacar(deLaPestana(), CLAVE_DE_CUANDO) ?? Number.NaN);
  for (const red of ["mainnet", "testnet"] as const) {
    const r = leer(red);
    if (r.llaves.filter((l) => !l.pide).length === 1 && ahora - entro < SIN_QUERER_MS && ahora >= entro) saltarLaProxima();
    if (r.google) escribir(red, { ...r, google: false });
  }
  poner(deLaPestana(), CLAVE_DE_CUANDO, null);
}

/** El próximo Entrar de esta pestaña va derecho a los tres botones. */
export const saltarLaProxima = (): void => poner(deLaPestana(), CLAVE_DEL_SALTO, "1");
export const hayQueSaltar = (): boolean => sacar(deLaPestana(), CLAVE_DEL_SALTO) !== null;
export const yaSeSalto = (): void => poner(deLaPestana(), CLAVE_DEL_SALTO, null);
