/**
 * Lo que dice la foto para compartir la campaña (`../foto-de-campana.ts`), en el idioma de la página. La foto se
 * dibuja aparte y se baja recién al pedirla: sus textos se arman acá, que viaja con la página, para que el armado del sitio meta
 * sus claves en el diccionario de la página.
 */

import type { Lang } from "../../idioma";
import { horaTexto, textoDelPremio } from "../formato";
import type { Bilingue, ColorDeCampana } from "../modelo";
import { sustituir } from "../sustituir";
import type { DatosDeLaFotoDeCampana } from "../foto-de-campana";
import type { LogoDelFormulario } from "./estado";
import { fechaYHoraDe } from "./horas";

/** La campaña tal como se va a activar: lo que la tarjeta cuenta de ella. */
export interface CampanaDeLaTarjeta {
  marca: string;
  color: ColorDeCampana | null;
  logo: LogoDelFormulario | null;
  /** Los montos de cada premio. Con el premio en mano solo cuenta cuántos son. */
  premios: bigint[];
  /** El premio escrito de una campaña de personas que lo entrega en mano, en los dos idiomas. */
  premioEnMano?: Bilingue;
  lugar: Bilingue;
  zona: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
}

/** El día con el de la semana, en la zona de la campaña y con mayúscula: Jueves 19 de noviembre. */
export function diaConSemana(ms: number, zona: string, idioma: Lang): string {
  const dia = new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", {
    timeZone: zona,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(ms);
  // En español va sin la coma que pone el navegador: es un renglón de la foto, no una frase.
  return dia.charAt(0).toLocaleUpperCase(idioma) + (idioma === "es" ? dia.replace(",", "") : dia).slice(1);
}

/** El día de la semana de un instante, en la zona de la campaña: sábado, Saturday. */
function diaDeLaSemana(ms: number, zona: string, idioma: Lang): string {
  return new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", { timeZone: zona, weekday: "long" }).format(ms);
}

/**
 * El día y las horas de la foto, cada cosa en su renglón: el día, de cuándo a cuándo se anota la gente, y el sorteo. Si el cierre o
 * el sorteo caen otro día que la apertura (un cierre pasada la medianoche, un sorteo al día siguiente), lo dicen con el día de la
 * semana de ese instante, en la zona de la campaña: la foto circula sin más contexto, y nadie tiene que ir el día equivocado.
 */
function cuandoEs(c: CampanaDeLaTarjeta, idioma: Lang, tx: (clave: string) => string): string[] {
  const hora = (ms: number): string => horaTexto(ms, c.zona, idioma);
  const otroDia = (ms: number): boolean => fechaYHoraDe(ms, c.zona).fecha !== fechaYHoraDe(c.abreMs, c.zona).fecha;
  const anotan = { abre: hora(c.abreMs), cierra: hora(c.cierraMs), dia: diaDeLaSemana(c.cierraMs, c.zona, idioma) };
  const sorteo = { sorteo: hora(c.sorteoMs), dia: diaDeLaSemana(c.sorteoMs, c.zona, idioma) };
  return [
    diaConSemana(c.abreMs, c.zona, idioma),
    sustituir(tx(otroDia(c.cierraMs) ? "ccFotoAnotanOtroDia" : "ccFotoAnotan"), anotan),
    sustituir(tx(otroDia(c.sorteoMs) ? "ccFotoSorteoOtroDia" : "ccFotoSorteo"), sorteo),
  ];
}

/**
 * Los textos de la foto en un idioma, con `tx` dando el texto de cada clave en ese idioma. El premio, el lugar y las horas
 * se dicen como en la página de la campaña, así la foto promete lo mismo que la gente ve al escanear.
 */
export function textosDeLaTarjeta(c: CampanaDeLaTarjeta, idioma: Lang, tx: (clave: string) => string): DatosDeLaFotoDeCampana {
  return {
    empresa: { nombre: c.marca, color: c.color, logo: c.logo },
    rotulo: tx("ccSorteo"),
    premio: textoDelPremio({ premios: c.premios, premioEnMano: c.premioEnMano }, idioma),
    cuando: cuandoEs(c, idioma, tx),
    lugar: c.lugar[idioma],
  };
}
