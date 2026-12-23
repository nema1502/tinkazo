import { lineaDelEvento } from "./evento-textos";
import type { Lang } from "./idioma";
import { fechaOCercana } from "./stellar/patrocinador";

/**
 * Cuándo se puede volver a sellar. El tope del mes vuelve el primer día del mes, y con el día alcanza. El tope de las 24 horas vuelve a
 * una hora cualquiera, casi siempre dentro del mismo día: con el día solo, la frase manda a esperar de más o no dice nada.
 */

/** Hasta cuánto falta se dice la hora y no el día. */
const CON_HORA_MS = 48 * 3_600_000;

/** Dicho como lo diría una persona, en la hora de este aparato: hoy a las, mañana a las o el día. */
export function cuandoVuelve(ms: number, idioma: Lang, ahora: number = Date.now()): string {
  const local = idioma === "en" ? "en-US" : "es-BO";
  const dias = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date(ahora).setHours(0, 0, 0, 0)) / 86_400_000);
  if (dias > 1) return lineaDelEvento("elDia", idioma, { dia: new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long" }).format(new Date(ms)) });
  // Hacia arriba, para no mandar a nadie un minuto antes.
  const hora = new Intl.DateTimeFormat(local, { hour: "numeric", minute: "2-digit", hour12: idioma === "en" }).format(new Date(Math.ceil(ms / 60_000) * 60_000)).replace(/\s/g, " ");
  return lineaDelEvento(dias === 1 ? "mananaALas" : "hoyALas", idioma, { hora });
}

/** El primer instante de un mes en UTC: así vuelve el tope del mes, y ese se dice con el día, como siempre. */
export const empiezaUnMes = (ms: number): boolean => {
  const d = new Date(ms);
  return d.getUTCDate() === 1 && ms % 86_400_000 === 0;
};

/** Una frase con su `{fecha}` puesta: con la hora si vuelve en menos de dos días y no es por el mes nuevo, y con el día si no. */
export function conCuandoVuelve(texto: string, liberaEn: unknown, idioma: Lang, cerca: string, ahora: number = Date.now()): string {
  const conHora = typeof liberaEn === "number" && liberaEn > ahora && liberaEn - ahora < CON_HORA_MS && !empiezaUnMes(liberaEn);
  if (!conHora) return texto.split("{fecha}").join(fechaOCercana(liberaEn, idioma, cerca));
  const cuando = cuandoVuelve(liberaEn, idioma, ahora);
  // La frase trae su "el {fecha}" (en inglés, "on {fecha}"), y la hora ya viene con sus palabras.
  return texto.split(idioma === "en" ? "on {fecha}" : "el {fecha}").join(cuando).split("{fecha}").join(cuando);
}
