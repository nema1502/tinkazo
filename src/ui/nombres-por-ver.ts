import { esLineaDePersona } from "../campana/forma-persona";
import { nombreDeLaLinea, ponerEtiquetas } from "../equipos/etiquetas";
import { laOtraDe } from "./misma-persona";
import type { Entry } from "./history";
import { AVISO_BORRAR_LO_SUYO } from "./noche-guardada";
import { queFalta } from "./sorteo-empezado";

/**
 * Los nombres de un sorteo sin terminar cuya lista sellada son líneas (una campaña) o cuentas (los equipos), en el orden de esa lista
 * (#744). Vivían solo en la pestaña (`equipos/etiquetas.ts`): al cerrarla, el que se seguía salía con Lugar 3 en vez de Nora.
 *
 * Quedan en este aparato hasta un día. Se borran antes si ya no le falta nada (`queFalta`), al salir de la cuenta y al borrar el historial, y los Términos
 * lo dicen (`tmQ4B`). No salen del navegador. Vuelven todos o ninguno: con solo los de quienes ganaron, el juego diría antes quién gana.
 */
const CLAVE = "tinkazo.nombres-por-ver";
export const DURA_MS = 24 * 3_600_000;

interface Sorteo {
  listHash: string;
  round: number;
  names?: readonly string[];
}
interface Guardado {
  k: string;
  de: string;
  t: number;
  nombres: string[];
}
const claveDe = (s: Sorteo): string => `${s.listHash}:${s.round}`;

function escribir(l: readonly Guardado[]): void {
  try {
    if (l.length) localStorage.setItem(CLAVE, JSON.stringify(l));
    else localStorage.removeItem(CLAVE);
  } catch {
    /* sin lugar, duran lo que la pestaña */
  }
}

/** Lo guardado. Lo que ya pasó su día, o es de cuando el reloj estaba adelantado, se borra acá. */
function leer(): Guardado[] {
  let todos: Guardado[] = [];
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as unknown;
    if (Array.isArray(l)) todos = l.filter((x: Partial<Guardado> | null): x is Guardado => typeof x?.k === "string" && typeof x.t === "number" && Array.isArray(x.nombres));
  } catch {
    /* sin almacenamiento, o rota: nada que devolver */
  }
  const ahora = Date.now(), quedan = todos.filter((x) => ahora - x.t >= 0 && ahora - x.t < DURA_MS);
  if (quedan.length < todos.length) escribir(quedan);
  return quedan;
}

/** Con cada anotación de Mis sorteos: los de un sorteo sin terminar quedan, y los de uno que ya no se sigue o está en duda se van. */
export function guardarLosNombres(e: Entry): void {
  const l = leer(), k = claveDe(e), esta = l.some((x) => x.k === k);
  if (queFalta(e) === "nada" || e.noCoincide) return esta ? escribir(l.filter((x) => x.k !== k)) : undefined;
  if (esta || !e.names?.length) return;
  const nombres = e.names.map((n) => nombreDeLaLinea(n) ?? "");
  if (nombres.some(Boolean)) escribir([...l, { k, de: e.organizer, t: Date.now(), nombres }]);
}

/** Antes de que el sorteo vuelva a la pantalla. Si esta pestaña ya los sabe, quedan los suyos. */
export function reponerLosNombres(s: Sorteo & { names: readonly string[] }): void {
  if (s.names.some((n) => nombreDeLaLinea(n) !== undefined)) return;
  const nombres = leer().find((x) => x.k === claveDe(s))?.nombres;
  if (nombres?.length !== s.names.length) return;
  ponerEtiquetas(new Map(s.names.flatMap((n, i): [string, string][] => (nombres[i] ? [[n, nombres[i]]] : []))), s.names.some((n) => esLineaDePersona(n)) ? "personas" : "equipos");
}

/** Los de una cuenta: salió, o borró su historial. */
export function olvidarLosNombresDe(cuenta: string | null): void {
  if (cuenta === null) return;
  const l = leer(), otra = laOtraDe(cuenta), quedan = l.filter((x) => x.de !== cuenta && x.de !== otra);
  if (quedan.length < l.length) escribir(quedan);
}

if (typeof window !== "undefined") {
  leer();
  document.addEventListener(AVISO_BORRAR_LO_SUYO, (e) => {
    for (const cuenta of (e as CustomEvent<string[]>).detail) olvidarLosNombresDe(cuenta);
  });
}
