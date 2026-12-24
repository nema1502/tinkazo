import { servicioDeLaCampana } from "./campana/cobro-evento";
import { DOLAR, dolaresEnTexto, totalConEnvios } from "./campana/comision-cuenta";
import { premiosDelEjemplo } from "./comision-texto";
import { type Lang, getLang } from "./idioma";
import { comisionDelBuild } from "./stellar/comision-config";
import { eventoDelBuild } from "./stellar/evento-config";
import { entornoDelBuild } from "./stellar/venta-piloto";

/**
 * La inscripción en tu evento, dicha en pantalla: lo que paga quien organiza para que la gente se anote sola desde su celular,
 * por todo el evento, según el tamaño. Anotarse es gratis, siempre, y cada texto lo dice.
 *
 * Con la misma forma que la comisión (`comision-texto.ts`): los textos llevan marcadores y este archivo pone los números, que
 * salen de la configuración del build (`stellar/evento-config.ts`). Sin el cobro del evento prendido no se dice nada: las páginas
 * traen su bloque dentro de un `<template data-con-evento>`, que no se ve ni lo lee un buscador mientras nadie lo ponga en la
 * página, y la respuesta de la portada queda como está.
 *
 * - `{chico}` y `{grande}`: lo que cuesta el evento hasta 150 y hasta 300 personas (`3` o `2,50`).
 * - `{x}`: lo que se pone para repartir 120 en 3 premios de 40 con el evento chico: los premios, la comisión, la inscripción y el
 *   envío de cada premio. Solo con el cobro de las campañas con dólares: si no, `null` y la tarjeta de la campaña de empresa
 *   queda como está.
 */

export interface TextoDelEvento {
  chico: string;
  grande: string;
  x: string | null;
}

/** Un monto redondo sin decimales (`3`), y con centavos siempre dos (`2,50`). */
function monto(stroops: bigint, idioma: Lang): string {
  return stroops % DOLAR === 0n ? (stroops / DOLAR).toString() : dolaresEnTexto(stroops, idioma);
}

/** Los números como se escriben en un idioma, o `null` si el cobro del evento está apagado. Sin entorno, el de este sitio. */
export function eventoTexto(idioma: Lang = getLang(), env: Record<string, unknown> = entornoDelBuild()): TextoDelEvento | null {
  const cobro = eventoDelBuild(env);
  const comision = comisionDelBuild(env);
  if (cobro === null || comision === null) return null;
  const chico = cobro.precios[150];
  let x: string | null = null;
  if (cobro.conDolares) {
    const premios = premiosDelEjemplo();
    // El mismo servicio que arma el panel y exige la sala: la comisión de los premios más la inscripción de hasta 150.
    const servicio = servicioDeLaCampana({ premios, enMano: false }, comision.pb, comision.minimo, chico);
    x = dolaresEnTexto(totalConEnvios(premios, servicio, comision.costoPremio ?? comision.costo), idioma);
  }
  return { chico: monto(chico, idioma), grande: monto(cobro.precios[300], idioma), x };
}

/** Cambia los marcadores de un texto por los números. `{x}` sin ejemplo queda como está. */
export function conElEvento(texto: string, e: TextoDelEvento): string {
  const con = texto.split("{chico}").join(e.chico).split("{grande}").join(e.grande);
  return e.x === null ? con : con.split("{x}").join(e.x);
}

/**
 * Lo que se suma a la respuesta de la portada sobre cuánto cuesta, en los dos idiomas, o `null` con el cobro apagado. Con solo el
 * cobro del premio en mano, dice que es para los eventos con premio en mano.
 */
export function faqConElEvento(env: Record<string, unknown> = entornoDelBuild()): { es: string; en: string } | null {
  const es = eventoTexto("es", env);
  const en = eventoTexto("en", env);
  if (es === null || en === null) return null;
  // Con solo el primer cobro (premio en mano) una campaña con premios en dólares también se anota sola y no paga la inscripción: la
  // frase dice que es para los eventos con premio en mano. Con el segundo cobro dice lo de siempre.
  const conDolares = es.x !== null;
  return {
    es: `Si organizás un evento${conDolares ? "" : " con premio en mano"} y querés que la gente se anote sola, pagás ${es.chico} dólares digitales por todo el evento hasta 150 personas y ${es.grande} hasta 300. Anotarse es gratis.`,
    en: `If you run an event${conDolares ? "" : " with a prize handed over in person"} and want people to sign up on their own, you pay ${en.chico} digital dollars for the whole event for up to 150 people and ${en.grande} for up to 300. Signing up is free.`,
  };
}
