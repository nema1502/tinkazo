/**
 * Lo que dice la tarjeta para compartir la campaña (`../tarjeta-para-compartir.ts`), en el idioma de la página. La tarjeta se
 * dibuja aparte y se baja recién al pedirla: sus textos se arman acá, que viaja con la página, para que el armado del sitio meta
 * sus claves en el diccionario de la página.
 */

import type { Lang } from "../../idioma";
import { horaTexto, textoDelPremio } from "../formato";
import type { Bilingue, ColorDeCampana } from "../modelo";
import { sustituir } from "../sustituir";
import type { TarjetaDeCampana } from "../tarjeta-para-compartir";
import type { LogoDelFormulario } from "./estado";
import { fechaYHoraDe, nombreCortoDeZona } from "./horas";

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

/**
 * Si la página está en una compu: puntero fino y ninguna pantalla táctil. Ahí la tarjeta se baja directo, porque la hoja de
 * compartir de una compu no sirve para subirla a las redes. Una laptop con pantalla táctil comparte, como un celular.
 */
export function esCompu(aparato: { punteroFino: boolean; toques: number }): boolean {
  return aparato.punteroFino && aparato.toques === 0;
}

/** El día con el de la semana, en la zona de la campaña y con mayúscula: Jueves, 19 de noviembre. */
export function diaConSemana(ms: number, zona: string, idioma: Lang): string {
  const dia = new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", {
    timeZone: zona,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(ms);
  return dia.charAt(0).toLocaleUpperCase(idioma) + dia.slice(1);
}

/** El día de la semana de un instante, en la zona de la campaña: sábado, Saturday. */
function diaDeLaSemana(ms: number, zona: string, idioma: Lang): string {
  return new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", { timeZone: zona, weekday: "long" }).format(ms);
}

/**
 * Las horas de la tarjeta: de cuándo a cuándo se anota la gente, y el sorteo. Si el cierre o el sorteo caen otro día que la
 * apertura (un cierre pasada la medianoche, un sorteo al día siguiente), lo dicen con el día de la semana de ese instante, en la
 * zona de la campaña: la tarjeta circula sin más contexto, y nadie tiene que ir el día equivocado.
 */
function horasDeLaTarjeta(c: CampanaDeLaTarjeta, idioma: Lang, tx: (clave: string) => string): string {
  const hora = (ms: number): string => horaTexto(ms, c.zona, idioma);
  const otroDia = (ms: number): boolean => fechaYHoraDe(ms, c.zona).fecha !== fechaYHoraDe(c.abreMs, c.zona).fecha;
  const anotan = { abre: hora(c.abreMs), cierra: hora(c.cierraMs), dia: diaDeLaSemana(c.cierraMs, c.zona, idioma) };
  const sorteo = { sorteo: hora(c.sorteoMs), dia: diaDeLaSemana(c.sorteoMs, c.zona, idioma) };
  return [
    sustituir(tx(otroDia(c.cierraMs) ? "ccTarjetaAnotanOtroDia" : "ccTarjetaAnotan"), anotan),
    sustituir(tx(otroDia(c.sorteoMs) ? "ccTarjetaSorteoOtroDia" : "ccTarjetaSorteo"), sorteo),
  ].join(" ");
}

/**
 * Los textos de la tarjeta en un idioma, con `tx` dando el texto de cada clave en ese idioma. El premio, el lugar y las horas
 * se dicen como en la página de la campaña, así la tarjeta promete lo mismo que la gente ve al escanear.
 */
export function textosDeLaTarjeta(c: CampanaDeLaTarjeta, idioma: Lang, tx: (clave: string) => string): TarjetaDeCampana {
  return {
    marca: c.marca,
    color: c.color,
    logo: c.logo,
    rotulo: tx("ccSorteo"),
    premio: textoDelPremio({ premios: c.premios, premioEnMano: c.premioEnMano }, idioma),
    gratis: tx("cpGratisCorto"),
    lugar: c.lugar[idioma],
    dia: diaConSemana(c.abreMs, c.zona, idioma),
    horas: horasDeLaTarjeta(c, idioma, tx),
    zona: sustituir(tx("ccZona"), { zona: nombreCortoDeZona(c.zona) }),
    anotarse: tx("ccTarjetaAnotate"),
  };
}
