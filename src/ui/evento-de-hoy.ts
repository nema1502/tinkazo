import { type EventoDeHoy, type QueHace, abiertoAhora, loDeEstaTanda, loQueGastaSolo, puedeSellar } from "../evento-cuenta";
import { type LineaDelEvento, lineaDelEvento } from "../evento-textos";
import type { Lang } from "../idioma";
import { eventoLeido, loQueLeQueda } from "../ingreso/tecla";
import { cobroPorUso } from "../stellar/cobro-oficial";
import { network } from "../stellar/config";
import { type EstadoDelPatrocinio, ultimoEstado } from "../stellar/patrocinador";

/**
 * Cuántos eventos le quedan a quien está adentro y si el sorteo que está armando entra en el de hoy. Es la única función que lo dice:
 * la usan la línea junto a la tecla, la mesa por momentos y las pantallas nuevas de la herramienta. No pregunta nada a la red: lee lo
 * que ya se supo con la página quieta (el ingreso propio en `ingreso/tecla.ts`, la cuenta de siempre en `ultimoEstado`).
 *
 * Con un servicio que no cuenta por evento, `porEvento` es falso y los números son los de siempre, en sorteos. También si la regla se
 * apagó y solo queda por terminar el evento de hoy: lo que entra en él no gasta, y así lo dice la línea.
 */
export interface LoDeHoy {
  /** Cuántos quedan: eventos con `porEvento`, y sorteos oficiales sin él. */
  quedan: number;
  porEvento: boolean;
  /** Qué hace el sorteo que se está armando y cuántos gasta. */
  que: QueHace;
  usa: number;
  /** El evento de hoy, si hay uno abierto: hasta cuándo, cuántas tandas lleva y cuántas más entran. */
  abierto: EventoDeHoy["abierto"];
  /** El tope de sorteos de la persona y, si está lleno, cuándo vuelve. */
  tope: EventoDeHoy["tope"] | null;
}

type Cuenta = { label: string; address: string } | null;

const armar = (evento: EventoDeHoy | null, quedan: number, premios: number, ahora: number): LoDeHoy => ({
  quedan,
  porEvento: evento?.prendida === true,
  ...loDeEstaTanda(evento, quedan, premios, ahora),
  abierto: abiertoAhora(evento, ahora),
  tope: evento?.tope ?? null,
});

/** Lo de hoy según lo que dijo el servicio de una cuenta de siempre (`/cupo`), o null si no lo dijo. */
export function loDelEstado(e: EstadoDelPatrocinio | null, premios: number, ahora: number = Date.now()): LoDeHoy | null {
  if (!e || e.rige === "cerrado" || !e.oficial?.acceso || !e.oficial.sorteos) return null;
  return armar(e.oficial.evento ?? null, e.oficial.sorteos.quedan, premios, ahora);
}

/** Lo de hoy para esa cuenta con `premios` ganadores, o null si no se sabe, si no es Oficial o si la cuenta paga la suya. */
export function eventoDeHoy(cuenta: Cuenta, premios: number, ahora: number = Date.now()): LoDeHoy | null {
  if (network.name !== "mainnet" || !cuenta) return null;
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cuenta.label === "Tinkazo") {
    const quedan = loQueLeQueda(cuenta.address);
    return quedan === null ? null : armar(eventoLeido(cuenta.address), quedan, premios, ahora);
  }
  return cobroPorUso() ? loDelEstado(ultimoEstado(cuenta.address), premios, ahora) : null;
}

/** Lo que se dice junto a Siguiente premio: si el que sigue entra en el evento de hoy o abre otro. null si no hay qué decir. */
export function lineaDelSiguiente(l: LoDeHoy | null, idioma: Lang): string | null {
  if (!l || (!l.porEvento && l.que !== "entra") || !puedeSellar(l.que)) return null;
  if (l.que !== "gasta") return lineaDelEvento("siguiente", idioma);
  return l.quedan === 1 ? lineaDelEvento("siguienteAbreElUltimo", idioma) : lineaDelEvento("siguienteAbre", idioma, { n: l.quedan });
}

/** Cuándo vuelve el tope, dicho como lo diría una persona, en la hora de este aparato. */
export function cuandoVuelve(ms: number, idioma: Lang, ahora: number = Date.now()): string {
  const local = idioma === "en" ? "en-US" : "es-BO";
  const dias = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date(ahora).setHours(0, 0, 0, 0)) / 86_400_000);
  if (dias > 1) return lineaDelEvento("elDia", idioma, { dia: new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long" }).format(new Date(ms)) });
  // Hacia arriba, para no mandar a nadie un minuto antes.
  const hora = new Intl.DateTimeFormat(local, { hour: "numeric", minute: "2-digit", hour12: idioma === "en" }).format(new Date(Math.ceil(ms / 60_000) * 60_000)).replace(/\s/g, " ");
  return lineaDelEvento(dias === 1 ? "mananaALas" : "hoyALas", idioma, { hora });
}

/** Lo que se dice junto a la tecla antes del toque: la línea entera y la corta, que es la que se ve. null si no hay nada del evento que decir. */
export function lineaDeHoy(l: LoDeHoy | null, premios: number, idioma: Lang, ahora: number = Date.now()): { entera: string; corta: string } | null {
  if (!l || (!l.porEvento && l.que !== "entra")) return null;
  const n = l.quedan;
  const decir = (entera: LineaDelEvento, corta: LineaDelEvento, datos: Record<string, string | number> = { n }) => ({ entera: lineaDelEvento(entera, idioma, datos), corta: lineaDelEvento(corta, idioma, { n: n - l.usa, ...datos }) });
  if (l.que === "tope" && l.tope) {
    const cuando = cuandoVuelve(l.tope.vuelve ?? ahora + 86_400_000, idioma, ahora);
    return decir("tope", "cortaTope", { max: l.tope.max, cuando });
  }
  if (l.que === "entra") return decir("entra", "cortaEntra");
  if (l.que === "cortesia") return decir("cortesia", "cortaCortesia");
  // Queda uno y este sorteo pide dos: por qué no alcanza, antes del toque.
  if (l.que === "no-alcanza") return n > 0 ? decir("noAlcanzaDos", "cortaNoAlcanzaDos") : decir("noAlcanza", "cortaNoAlcanza");
  // Más de 50 premios y gasta menos que un evento nuevo: es el de hoy, que pasa a contar uno más.
  if (l.usa < loQueGastaSolo(premios)) return decir("agranda", "cortaAgranda");
  const abreOtro = l.abierto !== null;
  if (l.usa === 2) {
    const entera = lineaDelEvento(abreOtro ? "abreDos" : "usaDos", idioma, { n });
    return { entera, corta: lineaDelEvento("cortaUsa", idioma, { usa: 2, n }) };
  }
  if (n === 1) return decir(abreOtro ? "abreElUltimo" : "usaElUltimo", "cortaElUltimo");
  if (!abreOtro) return { entera: lineaDelEvento("usaUno", idioma, { n }), corta: lineaDelEvento("cortaUsa", idioma, { usa: 1, n }) };
  return { entera: lineaDelEvento("abreOtro", idioma, { n }), corta: lineaDelEvento(n === 2 ? "cortaAbreElUltimo" : "cortaAbre", idioma, { n: n - 1 }) };
}
