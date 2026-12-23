import "./noche.css";
import { esc } from "./dom";
import { NOCHE_SEGUNDOS, type Noche, type SelloDeLaNoche } from "./noche";

/**
 * Lo que dicen de la noche la página del evento y Comprobar (`noche.ts`). Una línea
 * por cosa, con su color: verde si están todos, amarillo solo si falta un sorteo que
 * se hizo, y lo demás sin color y sin acusar.
 *
 * Sus textos viven en `noche-textos.ts` y bajan con este código (`noche-pagina.ts`),
 * solo con la noche a la vista: no van en el bloque de textos de cada página.
 */

/** Las claves de la noche que pinta esta vista: la prueba exige que estén en `noche-textos.ts`, en los dos idiomas. */
export const CLAVES_DE_LA_NOCHE = [
  "nocheTitulo",
  "nocheCompleta",
  "nocheUno",
  "nocheFalta",
  "nocheFaltaSinNumero",
  "nocheOtro",
  "nocheOtroSinNumero",
  "nocheSinSortear",
  "nocheSinSaber",
  "nocheSinMirar",
  "nocheIncompleta",
  "nocheTanda",
  "nocheTandaParte",
  "nocheTandaAjenaUna",
  "nocheTandaAjenas",
  "nocheTandaSinVerUna",
  "nocheTandaSinVer",
  "nocheOtraParteUna",
  "nocheOtrasPartes",
  "nocheSinComprobar",
  "nocheNoCuadra",
  "nocheParteSinOtras",
  "nocheEntraron",
  "nocheSalieron",
  "nocheSoloSalieron",
  "nocheEntroUno",
  "nocheSalioUno",
  "nocheSoloSalioUno",
  "nocheDeUnEvento",
  "nocheMirando",
  "nocheLarga",
  "nocheOjo",
  "nocheHoraOtroDia",
  "nocheSinCambios",
  "nocheYMas",
  "evTituloNoche",
  "evDetalleNoche",
  "evDetalleNocheDespues",
  "evTituloMirandoNoche",
  "evTituloParteSola",
  "evDetalleParteSola",
  "evDetalleOtrasPartes",
  "evTituloNocheSinMirar",
  "evDetalleNocheSinMirar",
] as const;

export type Texto = (clave: string) => string;

export interface LineaDeLaNoche {
  tipo: "ok" | "falta" | "neutral";
  texto: string;
}

/** Cuántos nombres se escriben de quienes entraron o salieron; el resto, contado. */
export const NOMBRES_A_LA_VISTA = 6;

/**
 * Las líneas de la noche de una cuenta. `conEvento`: lo compartido dice ser un evento (la página del evento, o un
 * comprobante con sus tandas hermanas). Sin eso, un comprobante suelto, los otros sorteos de la noche se cuentan sin
 * color: nadie dijo que fueran todos. `hora` escribe la hora de un sello.
 *
 * El amarillo (un sorteo que falta) es solo de la página del evento, que tiene los sorteos a la vista. Comprobar
 * (`comprobante`) muestra uno solo y sus tandas hermanas las escribe quien arma el enlace, sin que nada las ate: con
 * ellas cualquiera podría poner en amarillo un sorteo ajeno, o apagarlo nombrando el que escondió. Por eso ahí todo va
 * sin color: dice qué otros sorteos hizo la cuenta esa noche y cuántos, nunca que están todos. Un sorteo hecho lejos
 * de las tandas (`fuera`) también va sin color: puede ser otro evento de la misma cuenta. Y con un sello del que no
 * se supo si se sorteó, tampoco hay verde: ese sello se dice como lo que es.
 */
export function lineasDeLaNoche(n: Noche, o: { conEvento: boolean; comprobante?: boolean; hora: (s: number) => string; t: Texto }): LineaDeLaNoche[] {
  const { t, hora } = o;
  // En español de Bolivia la hora termina en "p. m.", con su punto: al final de una oración el punto va una sola vez.
  const con = (texto: string, s: SelloDeLaNoche): string =>
    texto
      .replace("{id}", s.id ?? "")
      .replace("{h}", hora(s.sealedAt))
      .replace(/\.\.(?= |$)/g, ".");
  const lineas: LineaDeLaNoche[] = [];
  const amarillo = o.conEvento && !o.comprobante;
  // Un sorteo del enlace que no se pudo comprobar tampoco deja decir que están todos: se dice en su línea.
  const limpia = n.escondidos.length === 0 && n.fuera.length === 0 && n.sinSaber.length === 0 && !n.sinComprobar?.length && !n.noCuadran?.length;
  const cuantos = n.enElEvento.length;
  // Los que el enlace dice que van en otra parte del evento: no están acá, así que no hay "están todos acá".
  const enOtra = n.enOtraParte?.length ?? 0;
  if (o.conEvento && n.escondidos.length === 0) {
    if (!n.completo) lineas.push({ tipo: "neutral", texto: t("nocheIncompleta") });
    else if (!limpia || enOtra > 0) {
      /* lo que no se sabe y lo de lejos van en su línea, más abajo */
    } else if (o.comprobante) lineas.push({ tipo: "neutral", texto: cuantos > 1 ? t("nocheDeUnEvento").replace("{n}", String(cuantos)) : t("nocheUno") });
    else if (cuantos > 1) lineas.push({ tipo: "ok", texto: t("nocheCompleta").replace("{n}", String(cuantos)) });
    else lineas.push({ tipo: "ok", texto: t("nocheUno") });
  }
  if (enOtra === 1) lineas.push({ tipo: "neutral", texto: t("nocheOtraParteUna") });
  else if (enOtra > 1) lineas.push({ tipo: "neutral", texto: t("nocheOtrasPartes").replace("{n}", String(enOtra)) });
  for (const s of n.escondidos) {
    if (amarillo) lineas.push({ tipo: "falta", texto: con(t(s.id ? "nocheFalta" : "nocheFaltaSinNumero"), s) });
    else lineas.push({ tipo: "neutral", texto: con(t(s.id ? "nocheOtro" : "nocheOtroSinNumero"), s) });
  }
  for (const s of n.fuera) lineas.push({ tipo: "neutral", texto: con(t(s.id ? "nocheOtro" : "nocheOtroSinNumero"), s) });
  for (const s of n.sinComprobar ?? []) lineas.push({ tipo: "neutral", texto: con(t("nocheSinComprobar"), s) });
  for (const s of n.noCuadran ?? []) lineas.push({ tipo: "neutral", texto: con(t("nocheNoCuadra"), s) });
  if (!o.conEvento && limpia && n.completo) lineas.push({ tipo: "neutral", texto: t("nocheUno") });
  for (const s of n.sinSortear) lineas.push({ tipo: "neutral", texto: con(t("nocheSinSortear"), s) });
  for (const s of n.sinSaber) lineas.push({ tipo: "neutral", texto: con(t("nocheSinSaber"), s) });
  if ((n.escondidos.length > 0 || n.fuera.length > 0) && !n.completo) lineas.push({ tipo: "neutral", texto: t("nocheIncompleta") });
  return lineas;
}

/**
 * El bloque de la noche: un título y una lista de líneas, todo escapado. Sin líneas, nada. El estado no va solo en el
 * color del borde: la línea verde lleva su visto y la de falta su signo, en negrita, y para el lector de pantalla
 * empieza con `ojo` ("Ojo:").
 */
export function htmlDeLaNoche(lineas: readonly LineaDeLaNoche[], titulo: string, ojo = ""): string {
  if (lineas.length === 0) return "";
  const linea = (l: LineaDeLaNoche): string => {
    if (l.tipo === "ok") return `<li class="check ok"><b>${esc(l.texto)}</b></li>`;
    if (l.tipo === "falta") return `<li class="check pending falta"><b>${ojo ? `<span class="sr-only">${esc(ojo)} </span>` : ""}${esc(l.texto)}</b></li>`;
    return `<li class="check"><span>${esc(l.texto)}</span></li>`;
  };
  return (
    `<section class="block ev-noche"><div class="head"><h2>${esc(titulo)}</h2></div><div class="body"><ul class="checks">` +
    lineas.map(linea).join("") +
    `</ul></div></section>`
  );
}

/**
 * La hora de un sello, como la lee la persona. Si cae otro día que el primer sello del evento (la noche son 12 horas
 * y puede cruzar la medianoche), lleva también el día: "02:30 del 21 de diciembre".
 */
export function horaDelSello(s: number, referencia: number, lang: string, t: Texto): string {
  const local = lang === "es" ? "es-BO" : "en-US";
  const hora = new Date(s * 1000).toLocaleTimeString(local, { hour: "2-digit", minute: "2-digit" });
  const dia = (x: number): string => new Date(x * 1000).toLocaleDateString(local, { day: "numeric", month: "long" });
  if (dia(s) === dia(referencia)) return hora;
  return t("nocheHoraOtroDia").replace("{h}", hora).replace("{d}", dia(s));
}

/** La hora de los sellos de una noche: el día cuenta desde el primer sello del evento de esa cuenta. */
export const horaDeLaNoche = (n: Pick<Noche, "desde">, lang: string, t: Texto): ((s: number) => string) => (s) =>
  horaDelSello(s, n.desde + NOCHE_SEGUNDOS, lang, t);

/**
 * "Tanda 2 de 6 de este evento". `enParte`: el enlace es una parte de un evento más largo, y las tandas de las otras partes
 * no se ven desde acá (su cuenta ni su hora vienen en el enlace): se cuentan las de esta parte y se dice.
 */
export function textoDeTanda(i: number, n: number, t: Texto, enParte = false): string {
  return t(enParte ? "nocheTandaParte" : "nocheTanda").replace("{i}", String(i)).replace("{n}", String(n));
}

/** Los nombres a la vista, con el resto contado. */
function nombres(lista: readonly string[], t: Texto): string {
  const vistos = lista.slice(0, NOMBRES_A_LA_VISTA).join(", ");
  const resto = lista.length - NOMBRES_A_LA_VISTA;
  return resto > 0 ? `${vistos} ${t("nocheYMas").replace("{n}", String(resto))}` : vistos;
}

/** Quién entró y quién salió desde la tanda anterior, en una o dos oraciones. Con una sola persona, en singular. */
export function textoEntreTandas(c: { entraron: readonly string[]; salieron: readonly string[] }, t: Texto): string {
  const llenar = (texto: string, lista: readonly string[]): string => texto.replace("{n}", String(lista.length)).replace("{nombres}", nombres(lista, t));
  const entraron = c.entraron.length ? llenar(t(c.entraron.length === 1 ? "nocheEntroUno" : "nocheEntraron"), c.entraron) : "";
  if (!c.salieron.length) return entraron || t("nocheSinCambios");
  const uno = c.salieron.length === 1;
  const clave = entraron ? (uno ? "nocheSalioUno" : "nocheSalieron") : uno ? "nocheSoloSalioUno" : "nocheSoloSalieron";
  const salieron = llenar(t(clave), c.salieron);
  return entraron ? `${entraron} ${salieron}` : salieron;
}
