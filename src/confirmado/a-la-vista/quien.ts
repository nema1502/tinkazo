/**
 * Quién organiza, si verificó su cuenta y eligió que su nombre se vea (#849). Lo dice el servicio y nadie más: se le pregunta por la cuenta
 * que selló, la que quedó en la red, y nunca por algo que traiga el enlace. Si no contesta, tarda, o contesta otra cosa, no se dice nada: el
 * sorteo se comprueba igual sin saber quién lo hizo.
 */
import { configDelPortero } from "../../stellar/patrocinio-config";

export interface QuienOrganiza {
  /** Como eligió mostrarlo. */
  nombre: string;
  /** Desde qué día está verificada, `2026-12-24`. */
  desde: string;
}
export type Red = "mainnet" | "testnet";

/** Lo que se espera al servicio. El comprobante no lo espera nunca: el nombre se suma cuando llega. */
export const ESPERA_MS = 6_000;
/** Lo más largo que contesta: un nombre y un día entran de sobra. */
const LARGO_DE_LA_RESPUESTA = 1_000;
const CUENTA = /^[GC][A-Z2-7]{55}$/;
/** Lo mismo que el servicio deja escribir (`nombre.ts`, en el portero), y el corto, que termina en punto. */
const PALABRA = "(?:\\p{Script=Latin}\\p{M}?)+(?:['-](?:\\p{Script=Latin}\\p{M}?)+)*\\.?";
const NOMBRE = new RegExp(`^${PALABRA}(?: ${PALABRA})+$`, "u"), LARGO_DEL_NOMBRE = 80;
const DIA_MS = 86_400_000;

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** Un día que existe y que ya empezó en algún lado. */
function dia(x: unknown, ahora: number): string | null {
  if (typeof x !== "string" || !/^\d{4}-\d\d-\d\d$/.test(x)) return null;
  const ms = Date.parse(`${x}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(x) && ms <= ahora + DIA_MS ? x : null;
}

/** Lo que contestó el servicio, o null si no hay un nombre que mostrar o no es lo que tiene que ser. */
export function leerQuien(cuerpo: unknown, ahora = Date.now()): QuienOrganiza | null {
  const { nombre, desde } = objeto(cuerpo), cuando = dia(desde, ahora);
  return typeof nombre === "string" && nombre.length <= LARGO_DEL_NOMBRE && NOMBRE.test(nombre) && cuando ? { nombre, desde: cuando } : null;
}

async function preguntar(red: Red, cuenta: string): Promise<QuienOrganiza | null> {
  const control = new AbortController(), reloj = setTimeout(() => control.abort(), ESPERA_MS);
  try {
    const base = new URL(configDelPortero({ red }).url ?? "");
    if (base.protocol !== "https:") return null;
    const r = await fetch(`${base.origin}/v1/identidad/de?cuenta=${encodeURIComponent(cuenta)}`, { credentials: "omit", referrerPolicy: "no-referrer", signal: control.signal });
    const texto = r.ok ? await r.text() : "";
    return texto.length <= LARGO_DE_LA_RESPUESTA ? leerQuien(JSON.parse(texto)) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}

const preguntadas = new Map<string, Promise<QuienOrganiza | null>>();
/** Quién es el dueño de la cuenta que selló. Una vez por cuenta y por carga: la página se pinta muchas veces. */
export function quienOrganiza(red: Red, cuenta: string | null | undefined): Promise<QuienOrganiza | null> {
  if (!cuenta || !CUENTA.test(cuenta)) return Promise.resolve(null);
  const clave = `${red}:${cuenta}`, ya = preguntadas.get(clave) ?? preguntar(red, cuenta);
  preguntadas.set(clave, ya);
  return ya;
}
/** Solo para las pruebas: una página que recién abre. */
export const olvidarLasPreguntas = (): void => preguntadas.clear();
