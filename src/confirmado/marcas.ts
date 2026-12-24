/**
 * Lo único que este aparato recuerda (#849): que dijo Ahora no, que fue a la página de Didit y si ya volvió, que ya vio la fiesta, y
 * cuántas veces salió el renglón. Y en la pestaña, un rato, el número con que volvió quien todavía tiene que entrar. Nunca el nombre del documento, el motivo de un no ni nada de lo que pasó allá.
 *
 * Va por persona, con la misma marca sin nombre que usa la llave (`llave/dueno.ts`): en una compu compartida, lo de una no es de la otra.
 */
import { esDe, marcaPara } from "../llave/dueno";

const CLAVE = "tinkazo.confirmado";
/** Con más personas que estas en un mismo aparato, se olvida la más vieja. */
const PERSONAS = 12;
export const ENTRE_RENGLONES_MS = 7 * 24 * 60 * 60 * 1000;
export const RENGLONES = 3;

export interface Marcas {
  ahoraNo?: true;
  /** Cuándo se fue a la página de Didit, y a qué vista de la herramienta vuelve. */
  fue?: number;
  a?: string;
  volvio?: true;
  /** Ya se le dijo que siga en su celular: esa ventana no se abre sola dos veces. */
  avisado?: true;
  fiesta?: true;
  /** Cuántas veces salió el renglón y cuándo fue la última. */
  veces?: number;
  ultima?: number;
}
type Fila = Marcas & { de: string };

function leerTodas(): Fila[] {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(x) ? x.filter((f): f is Fila => !!f && typeof f === "object" && typeof (f as Fila).de === "string") : [];
  } catch {
    return [];
  }
}

function guardar(todas: Fila[]): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(todas.slice(0, PERSONAS)));
  } catch {
    /* sin almacén */
  }
}

export function marcasDe(persona: string): Marcas {
  return leerTodas().find((f) => esDe(f.de, persona)) ?? {};
}

/** Anota o borra (con undefined) lo de una persona. Sin almacén, no se recuerda. */
export function marcar(persona: string, cambia: { [K in keyof Marcas]?: Marcas[K] | undefined }): void {
  const todas = leerTodas(), i = todas.findIndex((f) => esDe(f.de, persona)), suya: Fila = i < 0 ? { de: marcaPara(persona) ?? "" } : (todas.splice(i, 1)[0] as Fila);
  guardar([{ ...suya, ...cambia }, ...todas]);
}

/** Lo que quedó en marcha ya se vio, o no va más: al recargar no vuelve a salir solo. */
export const yaSeVio = (persona: string): void => marcar(persona, { fue: undefined, a: undefined, volvio: undefined });
/** Ahora no: lo que estaba esperando tampoco se abre solo. En Tu cuenta sigue estando. */
export const decirAhoraNo = (persona: string): void => marcar(persona, { ahoraNo: true, fue: undefined, a: undefined, volvio: undefined });

/** Alguien fue a la página de Didit desde este aparato y falta que vuelva. */
export const alguienFue = (): boolean => leerTodas().some((f) => f.fue !== undefined);
/** Volvió y todavía no hay ninguna cuenta: se anota en quien se fue último. */
export function volvioSinCuenta(): void {
  const todas = leerTodas(), ultima = todas.reduce<Fila | null>((a, f) => (f.fue !== undefined && f.fue > (a?.fue ?? -1) ? f : a), null);
  if (!ultima) return;
  ultima.volvio = true;
  guardar(todas);
}

/** Cuánto vale el enlace de Didit. Pasado eso, tampoco se espera más a quien se fue. */
export const VALE_MS = 60 * 60_000;
const FALTA_ENTRAR = "tinkazo.confirmado.vuelta";
let enMemoria: string | null = null;
/** El número con que volvió alguien que todavía tiene que entrar, para seguir apenas entre. Vive en esta pestaña y se saca al usarlo. */
export function faltaEntrar(revision: string | null): void {
  enMemoria = revision && `${Date.now()}.${revision}`;
  try {
    if (enMemoria) sessionStorage.setItem(FALTA_ENTRAR, enMemoria);
    else sessionStorage.removeItem(FALTA_ENTRAR);
  } catch {
    /* sin almacén queda en la memoria */
  }
}
export function tomarLaQueFalta(): string | null {
  let x = enMemoria;
  try {
    x ??= sessionStorage.getItem(FALTA_ENTRAR);
  } catch {
    /* sin almacén */
  }
  if (x === null) return null;
  faltaEntrar(null);
  const [cuando, revision] = x.split(".");
  return revision && Date.now() - Number(cuando) < VALE_MS ? revision : null;
}

/** Si el renglón puede salir: una vez por semana como mucho, y tres en total. */
export function vaElRenglon(persona: string, ahora = Date.now()): boolean {
  const { ahoraNo, veces = 0, ultima = 0 } = marcasDe(persona);
  return !ahoraNo && veces < RENGLONES && ahora - ultima >= ENTRE_RENGLONES_MS;
}
