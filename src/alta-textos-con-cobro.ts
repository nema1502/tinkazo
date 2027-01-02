import { parseModeValue } from "./stellar/modo-valor";
import { banderasDeVenta, entornoDelBuild, ventaAbiertaATodos } from "./stellar/venta-piloto";
import { FECHA_DE_LA_PREGUNTA } from "./confianza-activacion";
import { FECHA_DEL_AVISO_DE_ERRORES } from "./errores/fecha";
import { DIA_DEL_EVENTO_COMO_UNO } from "./evento-desde";
import { DIA_DE_LOS_NOMBRES, DIA_DEL_VIDEO } from "./video-desde";
import { fechaDeLosTerminos, MESES_EN, MESES_ES } from "./fecha-de-los-terminos";

export { fechaDeLosTerminos };

/**
 * Lo que dicen las páginas públicas con la compra de sorteos oficiales abierta (`VITE_ALTA_PAGO=1` con
 * `VITE_VENTA_ABIERTA=1`): cada sorteo que organizás se paga, de 1 a 50 por compra, con el precio que da el servidor.
 * El diccionario cambia solo en un build con la compra prendida, y el HTML de cada página (lo que se ve antes de que cargue
 * el JavaScript y lo que leen los buscadores) cambia al construir, con `conCobroEnLaPagina`, solo con la venta abierta a
 * todos. El HTML de origen no cambia: apagadas las dos banderas, el sitio sale igual que siempre.
 *
 * Cuatro partes:
 *
 * - `textosConCobro()`: las claves que ya existen y cambian con la compra. Ninguna promete que es gratis para siempre ni
 *   que los precios se publican pronto, ninguna pide el cupón de tu evento, y todas nombran lo gratis con la misma frase
 *   que el resto del sitio (los primeros 3 sorteos oficiales), así el gratis por mes la cambia igual (`conGratisMes`).
 *   `tmMore4` (la fecha de los términos) entra solo con `FECHA_DEL_COBRO` puesta.
 * - `TEXTOS_COBRO`: las claves nuevas, que están siempre en el diccionario y se ven solo con la compra: la fila de precios
 *   de `precios.html` y lo que se compra en `terminos.html`. En el HTML de origen van adentro de un
 *   `<template data-con-cobro>`: con la venta en piloto lo pone `paginas-cobro.ts` en la pestaña con la marca, y con la venta
 *   abierta sale del template al construir.
 * - `ESTATICOS_CON_COBRO`: lo que no pasa por el diccionario (los datos para buscadores y la vista previa al compartir),
 *   que `CAMBIOS_ESTATICOS_CON_COBRO` cambia al construir.
 * - `FRASES_SIN_COBRO`: lo que dicen hoy las páginas y deja de ser cierto con la compra. La publicación de producción con la
 *   venta abierta no sale si una página, ya construida, todavía dice alguna (`problemasDeLasPaginasConCobro`).
 *
 * Ningún texto tiene un precio: los montos, el mínimo y el máximo salen siempre del servidor (`/v1/alta/precios`), los
 * mismos que usa el panel de la compra (`stellar/alta-oferta.ts`). Importa solo la puerta del piloto
 * (`stellar/venta-piloto.ts`), que no importa nada: lo lee también `vite.config.ts`.
 *
 * Con la venta en piloto (sin `VITE_VENTA_ABIERTA=1`), el diccionario cambia solo en una pestaña con la marca del
 * piloto, y el HTML queda el de hoy: nadie sin la marca ve la compra.
 *
 * El commit que abre la venta en el sitio pone `FECHA_DEL_COBRO` con el día en que se publica (AAAA-MM-DD), como
 * `FECHA_DEL_GRATIS_MES`, y sus filas de la tabla de banderas. Sin la fecha la publicación de producción con la venta
 * abierta no sale. Para volver atrás alcanza con vaciar las dos variables: el HTML de origen nunca cambió.
 */

/**
 * El día en que se abre la compra en el sitio, que es desde cuando valen los términos con la compra (AAAA-MM-DD). `null`
 * mientras no se decide: la fecha de los términos queda la de hoy y la publicación de producción con la venta abierta no
 * sale. La pone el commit que abre la venta, nunca antes.
 */
export const FECHA_DEL_COBRO: string | null = null;

type Textos = { es: Record<string, string>; en: Record<string, string> };

/**
 * La compra está a la vista: `VITE_ALTA=1` con la dirección del portero de la red principal, y la compra prendida
 * (`VITE_ALTA_PAGO=1`, que se lee en la puerta del piloto). Sin entorno, el de este sitio en esta pestaña: con la venta
 * en piloto, solo con su marca. Es lo mismo que `banderasDeAlta(env, "mainnet").pago` de `stellar/alta-config.ts`, sin
 * importarlo: este archivo lo lee también `vite.config.ts`, y el diccionario no tiene que depender de la configuración
 * de la billetera.
 */
export function cobroEnElBuild(env?: Record<string, unknown>): boolean {
  const e = env ?? entornoDelBuild();
  const portero = typeof e.VITE_PATROCINIO_URL_MAINNET === "string" && e.VITE_PATROCINIO_URL_MAINNET.trim().replace(/\/+$/, "") !== "";
  return e.VITE_ALTA === "1" && portero && banderasDeVenta(env).pago;
}

const deployments = (texto: string): string => `<a href="https://github.com/nema1502/tinkazo/blob/main/docs/deployments.md" target="_blank" rel="noopener">${texto}</a>`;

/**
 * Las claves que ya existen y cambian con la compra prendida. Son las del modo Oficial de hoy (`i18n-modo-oficial.ts`) con
 * la frase de Para más cambiada por lo que se paga (`PARA_MAS_CON_COBRO`), y la descripción de la página para meetups
 * sin decir que todo es gratis. La tarjeta Organizar de precios sigue diciendo 3 gratis: eso no
 * cambia.
 */
const CON_COBRO: Textos = {
  es: {
    prNote: "Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre.",
    // precios.html: la nota de arriba con lo que paga una empresa (`data-i-con-comision`) dice lo mismo que prNote, más ese precio.
    prNoteComision:
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. " +
      "Si tu gente se anota sola, con un QR y tu marca, pagás US$ {p}. Participar y comprobar es gratis, siempre.",
    prCardOrganizeLine: "Tus primeros sorteos oficiales. Después, pagás cada uno.",
    // La descripción de precios.html, para buscadores: de 140 a 160 caracteres, también con el gratis por mes.
    descPrecios: "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis. Para más, paga cada uno que organiza.",
    faq3a:
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre. Si tu gente se anota sola, con un QR y tu marca, pagás un precio fijo. Los precios están en la página Precios. En el modo Oficial, Tinkazo cubre la comisión de la red mientras te queden usos en Oficial. En ese modo, quien entra con su propia billetera la paga de su cuenta.",
    rulF3B:
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre. " +
      "Si tu gente se anota sola, con un QR y tu marca, pagás un precio fijo, como dice la página Precios.",
    nextBody:
      "Al cerrar la lista, se sella antes de que exista el número que decide, y cualquier cambio posterior se nota. El costo de sellar lo paga Tinkazo en el modo Prueba, y también en el modo Oficial mientras te queden sorteos oficiales. Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre. En el modo Oficial, quien entra con su propia billetera paga la comisión de la red, que es de centavos. En el modo Prueba, guardá el comprobante de tus sorteos, porque sirve para volver a comprobarlos aunque la red de prueba se borre, cosa que pasa cada tanto.",
    cfCostoB: `Grabar cada sorteo en la red tiene un costo. Lo cobra la red, no Tinkazo, y casi todo es renta de almacenamiento: cambia con el uso de la red. En el modo Prueba lo paga Tinkazo. En el modo Oficial lo paga Tinkazo mientras te queden usos en Oficial, y quien entra con su propia billetera lo paga de su cuenta. Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre. Las cifras medidas, con su fecha, están en ${deployments("la lista de costos")}.`,
    tmPatrocinio:
      "En el modo Prueba, Tinkazo cubre la comisión que cobra la red por sellar y sortear. Puede haber un tope por cuenta y por mes. Si se agota, se puede pagar con la propia cuenta o esperar a que vuelva. Si hay tope, para llevar la cuenta el servicio guarda cuántos sellos y sorteos hizo cada cuenta, sin nombres ni listas. En el modo Oficial, Tinkazo cubre esa comisión mientras te queden sorteos oficiales. En ese modo, quien entra con su propia billetera la paga de su cuenta. Organizá tus primeros 3 sorteos oficiales gratis. Para más, pagás cada sorteo que organizás. Participar y comprobar es gratis, siempre. Los 3 sorteos oficiales gratis se dan una sola vez por persona y valen 60 días desde que los recibís.",
    // La página para meetups: la descripción dice que participar es gratis, no que todo lo es. La portada ya lo dice así siempre.
    descMeetup: "Sorteá en tu meetup en pantalla grande, con un resultado que cualquiera comprueba desde su celular. Pegá la lista o subí la de Luma. Participar es gratis.",
    // El no del portero a una cuenta que todavía no se activó (la caja de la red, el error al sellar, Siguiente premio). Solo
    // del diccionario: no está en ninguna página. Con la compra abierta no se pide el cupón de un evento: la cuenta se
    // deja lista en su paso, con lo que dé en ese momento (el regalo de bienvenida, o un cupón si lo tiene).
    "errAnchor.porteroSinAlta": "Tu cuenta todavía no tiene acceso al modo Oficial. Dejala lista para organizar sorteos oficiales.",
  },
  en: {
    prNote: "Run your first 3 Live draws for free. For more, you pay for each draw you run. Taking part and checking are always free.",
    prNoteComision:
      "Run your first 3 Live draws for free. For more, you pay for each draw you run. " +
      "If people sign up on their own, with a QR code and your brand, you pay US$ {p}. Taking part and checking are always free.",
    prCardOrganizeLine: "Your first Live draws. After that, you pay for each one.",
    descPrecios: "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free. For more, they pay for each one they run.",
    faq3a:
      "Run your first 3 Live draws for free. For more, you pay for each draw you run. Taking part and checking are always free. If people sign up on their own, with a QR code and your brand, you pay one fixed price. The prices are on the Pricing page. In Live mode, Tinkazo covers the network's charge while you have Live uses left. In that mode, if you sign in with your own wallet, you pay it from your account.",
    rulF3B:
      "Run your first 3 Live draws for free. For more, you pay for each draw you run. Taking part and checking are always free. " +
      "If people sign up on their own, with a QR code and your brand, you pay one fixed price, as the Pricing page says.",
    nextBody:
      "When you close the list, it is sealed before the number that decides exists, and any later change shows up. Tinkazo pays the cost of sealing in Test mode, and in Live mode too while you have Live draws left. Run your first 3 Live draws for free. For more, you pay for each draw you run. Taking part and checking are always free. In Live mode, if you sign in with your own wallet, you pay the network's charge, which is a few cents. In Test mode, keep the receipts of your draws, because they let anyone check them again even if the test network gets wiped, which happens from time to time.",
    cfCostoB: `Recording each draw on the network has a cost. The network charges it, not Tinkazo, and almost all of it is storage rent: it changes with how much the network is used. In Test mode Tinkazo pays it. In Live mode Tinkazo pays it while you have Live uses left, and if you sign in with your own wallet, you pay it from your account. Run your first 3 Live draws for free. For more, you pay for each draw you run. Taking part and checking are always free. The measured figures, with their dates, are in ${deployments("the list of costs")}.`,
    tmPatrocinio:
      "In Test mode, Tinkazo covers the charge the network makes for sealing and drawing. There may be a cap per account per month. If it runs out, you can pay with your own account or wait for it to come back. If there is a cap, to keep count the service stores how many seals and draws each account has made, with no names or lists. In Live mode, Tinkazo covers that charge while you have Live draws left. In that mode, if you sign in with your own wallet, you pay it from your account. Run your first 3 Live draws for free. For more, you pay for each draw you run. Taking part and checking are always free. The 3 free Live draws are given only once per person and last 60 days from when you get them.",
    descMeetup: "Run the draw at your meetup on a big screen, with a result anyone can check from their phone. Paste the list or upload the one from Luma. Taking part is free.",
    "errAnchor.porteroSinAlta": "Your account doesn't have access to Live mode yet. Get it ready to run Live draws.",
  },
};

/**
 * La frase del modo Oficial de hoy que la compra cambia en cada texto, y la que la reemplaza. La usan `CON_COBRO` (sus
 * pruebas lo fijan contra `i18n-modo-oficial.ts`) y la respuesta de la portada con el costo del retiro
 * (`costo-del-retiro-portada.ts`).
 */
export const PARA_MAS_CON_COBRO: { es: readonly [string, string]; en: readonly [string, string] } = {
  es: ["Para más, usá un cupón.", "Para más, pagás cada sorteo que organizás."],
  en: ["For more, use a coupon.", "For more, you pay for each draw you run."],
};

/** El día en que salió Tu marca (AAAA-MM-DD). */
export const DIA_DE_TU_MARCA = "2026-12-24";
/** El día desde el que los términos dicen que un evento se puede guardar al preparar su pago (`tmMoreCampanas`). */
export const DIA_DEL_LUGAR = "2026-12-25";
/** El día desde el que los términos dicen el precio fijo de una empresa (`tmComisionB`). Es el de su publicación: si sale otro día, se corre. */
export const DIA_DEL_PRECIO_FIJO = "2027-01-02";
/** El día desde el que los términos dicen qué ve quien abre tarde el enlace en vivo (`tmCortoB`). */
export const DIA_DE_QUIEN_LLEGA_TARDE = "2026-12-29";
/** El día desde el que los términos dicen el tope de quien solo tuvo sorteos gratis (`tmUnoC`), que es el del despliegue del servicio. */
export const DIA_DEL_TOPE_DE_REGALO = "2027-01-02";
/** El día desde el que los términos dicen que el navegador recuerda qué shows se vieron (`tmQ4B`): el evento y el comprobante en
 * `shows-vistos.ts`, y el en vivo en `lo-que-vi.ts`. */
export const DIA_DE_LOS_SHOWS = "2027-01-01";

/**
 * Lo que dice la fecha de los términos (`tmMore4`), con las cosas que se fueron sumando y el día de cada una. Arriba va
 * la más nueva y las demás quedan como lo que se había sumado antes, hasta el modo Oficial del 11 de noviembre de 2026,
 * que es el piso de la frase. Son catorce: el precio fijo de una empresa (`DIA_DEL_PRECIO_FIJO`), el tope de quien solo tuvo sorteos gratis (`DIA_DEL_TOPE_DE_REGALO`), el permiso para todo el evento, que lo pone solo el armado que lo trae (`permiso-en-terminos.ts`), qué shows se vieron (`DIA_DE_LOS_SHOWS`), qué ve quien abre tarde el enlace en vivo (`DIA_DE_QUIEN_LLEGA_TARDE`), los nombres completos de los premios (`DIA_DE_LOS_NOMBRES`), guardar un evento al preparar su pago (`DIA_DEL_LUGAR`), Tu marca (`DIA_DE_TU_MARCA`), el video del sorteo (`DIA_DEL_VIDEO`), el evento entero que cuenta como uno (`DIA_DEL_EVENTO_COMO_UNO`), la pregunta de
 * si confiaste en el resultado (`FECHA_DE_LA_PREGUNTA`) y el aviso de que algo falló (`FECHA_DEL_AVISO_DE_ERRORES`), las
 * nueve ya en el texto de hoy, el gratis por mes (`FECHA_DEL_GRATIS_MES`) y la compra (`FECHA_DEL_COBRO`).
 */
export type Sumado = "precio" | "regalo" | "permiso" | "shows" | "tarde" | "nombres" | "lugar" | "marca" | "video" | "evento" | "pregunta" | "errores" | "gratis" | "compra";

/** Qué se sumó, como lo dice la frase de la vigencia en cada idioma. */
const SUMADO: Record<"es" | "en", Record<Sumado, string>> = {
  es: {
    precio: "el precio fijo para organizar un sorteo con tu marca y lo que cuesta mandar un premio",
    regalo: "el tope de 8 sorteos en 24 horas si solo tuviste sorteos gratis",
    permiso: "el permiso para todo el evento y guardar si la llave de cada aparato se copia a tus otros equipos",
    shows: "que tu navegador recuerde qué shows viste",
    tarde: "que quien abre tarde el enlace en vivo vea quién ganó en los dos últimos sorteos",
    nombres: "que tu navegador recuerde los nombres completos de los premios",
    lugar: "guardar un evento desde que preparás su pago",
    marca: "Tu marca",
    video: "el video de cada sorteo y que tu navegador recuerde con qué juego se vio",
    evento: "el evento entero que cuenta como uno solo",
    pregunta: "la pregunta de si confiaste en el resultado, después de comprobarlo",
    errores: "el aviso que la página nos manda sola cuando algo falla",
    gratis: "los sorteos oficiales gratis de cada mes",
    compra: "la compra de sorteos oficiales",
  },
  en: {
    precio: "the fixed price to organize a draw with your brand and what sending a prize costs",
    regalo: "the limit of 8 draws in 24 hours if you have only had free draws",
    permiso: "the permission for the whole event and keeping whether each device's key is copied to your other devices",
    shows: "having your browser remember which shows you watched",
    tarde: "letting anyone who opens the live link late see who won the last two draws",
    nombres: "having your browser remember the full names of the prizes",
    lugar: "keeping an event from the moment you get ready to pay for it",
    marca: "Your brand",
    video: "the video of each draw and having your browser remember which game it was shown with",
    evento: "whole events that count as one",
    pregunta: "the question about whether you trusted the result, after checking it",
    errores: "the report the page sends us by itself when something fails",
    gratis: "free Live draws each month",
    compra: "buying Live draws",
  },
};

/** Si dos cosas se suman el mismo día, va arriba la primera de la lista. */
const ORDEN_EN_UN_MISMO_DIA: readonly Sumado[] = ["precio", "regalo", "permiso", "shows", "tarde", "nombres", "lugar", "marca", "video", "evento", "gratis", "compra", "pregunta", "errores"];

/** El día del modo Oficial y cómo lo dice la frase, para que lo que se sumó después quede arriba. */
const OFICIAL = {
  es: { dia: "11 de noviembre de 2026", sumo: "cuando sumamos el modo Oficial y,", sumado: "El 11 de noviembre de 2026 habíamos sumado el modo Oficial y," },
  en: { dia: "November 11, 2026", sumo: "when we added Live mode and,", sumado: "On November 11, 2026 we had added Live mode and," },
} as const;

/** La frase de la fecha de los términos sin nada sumado después del modo Oficial: la de antes de la pregunta. */
export const VIGENCIA_SOLO_OFICIAL: { es: string; en: string } = {
  es: `Vigentes desde el ${OFICIAL.es.dia}, ${OFICIAL.es.sumo}`,
  en: `In effect since ${OFICIAL.en.dia}, ${OFICIAL.en.sumo}`,
};

/** Lo que sigue a la frase del modo Oficial en la fecha de los términos con la compra, que no cambia con las fechas. */
const COLA_DE_LA_VIGENCIA: { es: string; en: string } = {
  es: " en ese modo, la llave de las cuentas que entran con Google pasó a protegerla Turnkey. El 16 de diciembre de 2026 también sumamos preparar tu celular o tu compu para sellar, y el 24 corregimos a dónde van tus datos con Google. Si cambian, cambia esta página, con su fecha.",
  en: " in that mode, the key of accounts that sign in with Google became protected by Turnkey. On December 16, 2026 we also added setting up your phone or computer to seal, and on the 24th we corrected where your data goes with Google. If they change, this page changes, with its date.",
};

/** Una cosa sumada y su día (AAAA-MM-DD). */
export interface HechoDeLaVigencia {
  sumado: Sumado;
  fecha: string;
}

/** Una oración de la frase de la vigencia: la primera dice desde cuándo valen los términos y las demás lo que ya se había sumado. */
function oracion(idioma: "es" | "en", laPrimera: boolean, dia: string, que: string): string {
  if (idioma === "es") return laPrimera ? `Vigentes desde el ${dia}, cuando sumamos ${que}.` : `El ${dia} habíamos sumado ${que}.`;
  return laPrimera ? `In effect since ${dia}, when we added ${que}.` : `On ${dia} we had added ${que}.`;
}

/**
 * La frase de la fecha de los términos, desde el comienzo de la oración que dice desde cuándo valen hasta la del modo Oficial, con lo sumado de más nuevo a más
 * viejo. Sin nada sumado, la de antes de la pregunta. Los días tienen que ser AAAA-MM-DD válidos.
 */
export function vigenciaDeLosTerminos(idioma: "es" | "en", hechos: readonly HechoDeLaVigencia[]): string {
  const ordenados = [...hechos].sort((a, b) =>
    a.fecha === b.fecha ? ORDEN_EN_UN_MISMO_DIA.indexOf(a.sumado) - ORDEN_EN_UN_MISMO_DIA.indexOf(b.sumado) : a.fecha < b.fecha ? 1 : -1,
  );
  if (ordenados.length === 0) return VIGENCIA_SOLO_OFICIAL[idioma];
  const oraciones = ordenados.map((h, i) => oracion(idioma, i === 0, (fechaDeLosTerminos(h.fecha) ?? { es: h.fecha, en: h.fecha })[idioma], SUMADO[idioma][h.sumado]));
  return [...oraciones, OFICIAL[idioma].sumado].join(" ");
}

const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Cómo se escribe un día en la frase de la vigencia, en cada idioma. */
const DIA_ESCRITO = { es: String.raw`\d{1,2} de [a-z]+ de \d{4}`, en: String.raw`[A-Z][a-z]+ \d{1,2}, \d{4}` } as const;

/** Una oración de la frase como expresión regular, con su día y lo que se sumó en grupos o sin ellos. */
function oracionComoExpresion(idioma: "es" | "en", laPrimera: boolean, conGrupos: boolean): string {
  const que = Object.values(SUMADO[idioma]).map(escapar).join("|");
  return escapar(oracion(idioma, laPrimera, "\u0001", "\u0002"))
    .replace("\u0001", conGrupos ? `(${DIA_ESCRITO[idioma]})` : DIA_ESCRITO[idioma])
    .replace("\u0002", conGrupos ? `(${que})` : `(?:${que})`);
}

/** Donde un texto trae la frase de la vigencia: la de `vigenciaDeLosTerminos`, con una cosa sumada o más, o la de antes de la pregunta. */
const FRASE_DE_LA_VIGENCIA: Record<"es" | "en", RegExp> = (() => {
  const armar = (idioma: "es" | "en"): RegExp =>
    new RegExp(
      `${oracionComoExpresion(idioma, true, false)}(?: ${oracionComoExpresion(idioma, false, false)})* ${escapar(OFICIAL[idioma].sumado)}|${escapar(VIGENCIA_SOLO_OFICIAL[idioma])}`,
      "g",
    );
  return { es: armar("es"), en: armar("en") };
})();

/** Lo sumado que dice una frase de la vigencia, con el día de cada cosa en AAAA-MM-DD. */
function hechosDeLaFrase(idioma: "es" | "en", frase: string): HechoDeLaVigencia[] {
  const una = new RegExp(`${oracionComoExpresion(idioma, true, true)}|${oracionComoExpresion(idioma, false, true)}`, "g");
  const hechos: HechoDeLaVigencia[] = [];
  for (const m of frase.matchAll(una)) {
    const fecha = fechaEscrita((m[1] ?? m[3]) as string, idioma);
    const texto = (m[2] ?? m[4]) as string;
    const sumado = (Object.keys(SUMADO[idioma]) as Sumado[]).find((k) => SUMADO[idioma][k] === texto);
    if (sumado && fecha) hechos.push({ sumado, fecha });
  }
  return hechos;
}

/**
 * Las claves que cambian con la compra prendida, para ponerlas encima del diccionario. Con `fecha` (AAAA-MM-DD) suma la
 * fecha de los términos, con la compra, el evento entero que cuenta como uno, la pregunta de si confiaste en el resultado y
 * el aviso de que algo falló, cada una con su día y la más nueva arriba (`vigenciaDeLosTerminos`). Sin `fecha`, los términos
 * siguen con la de hoy. `fechaDeLaPregunta`, `fechaDelAviso`, `fechaDelEvento`, `fechaDelVideo`, `fechaDeTuMarca` y `fechaDelLugar` son los días de
 * las otras seis, para probar el orden con otros, o sin alguna de las tres últimas con `null`.
 */
export function textosConCobro(
  fecha: string | null = FECHA_DEL_COBRO,
  fechaDeLaPregunta: string = FECHA_DE_LA_PREGUNTA,
  fechaDelAviso: string = FECHA_DEL_AVISO_DE_ERRORES,
  fechaDelEvento: string = DIA_DEL_EVENTO_COMO_UNO,
  fechaDelVideo: string | null = DIA_DEL_VIDEO,
  fechaDeTuMarca: string | null = DIA_DE_TU_MARCA,
  fechaDelLugar: string | null = DIA_DEL_LUGAR,
): Textos {
  const f = fechaDeLosTerminos(fecha);
  const vigencia = (idioma: "es" | "en"): string =>
    vigenciaDeLosTerminos(idioma, [
      { sumado: "pregunta", fecha: fechaDeLaPregunta },
      { sumado: "errores", fecha: fechaDelAviso },
      { sumado: "evento", fecha: fechaDelEvento },
      ...(fechaDelLugar ? [{ sumado: "lugar" as const, fecha: fechaDelLugar }] : []),
      ...(fechaDeTuMarca ? [{ sumado: "marca" as const, fecha: fechaDeTuMarca }] : []),
      ...(fechaDelVideo ? [{ sumado: "precio" as const, fecha: DIA_DEL_PRECIO_FIJO }, { sumado: "regalo" as const, fecha: DIA_DEL_TOPE_DE_REGALO }, { sumado: "shows" as const, fecha: DIA_DE_LOS_SHOWS }, { sumado: "tarde" as const, fecha: DIA_DE_QUIEN_LLEGA_TARDE }, { sumado: "nombres" as const, fecha: DIA_DE_LOS_NOMBRES }, { sumado: "video" as const, fecha: fechaDelVideo }] : []),
      { sumado: "compra", fecha: fecha as string },
    ]) + COLA_DE_LA_VIGENCIA[idioma];
  return {
    es: { ...CON_COBRO.es, ...(f ? { tmMore4: vigencia("es") } : {}) },
    en: { ...CON_COBRO.en, ...(f ? { tmMore4: vigencia("en") } : {}) },
  };
}

/**
 * Las claves nuevas de la compra, siempre en el diccionario. Se ven solo con la compra prendida: van en los
 * `<template data-con-cobro>` de `precios.html` y `terminos.html` y en la lista que arma `paginas-cobro.ts`.
 * En la lista, el monto, los sorteos, el mínimo y el máximo de cada fila salen del servidor (`{sorteos}`, `{precio}`,
 * `{dias}`, `{usdc}`, `{minimo}`, `{maximo}`, `{paso}`). Lo del QR del banco (`tmCompraPagoQr` y `tmCompraDatosQr`) va en el
 * HTML con `data-con-qr` y escondido: se ve solo con la compra con QR en el build.
 */
export const TEXTOS_COBRO: Textos = {
  es: {
    // precios.html: un título, una sola línea y la lista que da el servidor.
    prPaqT: "Sorteos oficiales",
    prPaqAyuda: "Se compran desde tu cuenta, en el modo Oficial.",
    prPaqPrecio: "{sorteos} por {precio}",
    prPaqDias: "Para usar en {dias} días.",
    prPaqDia1: "Para usar en 1 día.",
    prPaqNada: "Ahora no hay sorteos oficiales a la venta.",
    prPaqSinRespuesta: "Ahora no podemos mostrar los precios. Probá de nuevo más tarde.",
    prPaqTerminos: "Qué comprás y cómo pedir una devolución",
    // La fila de la venta por unidad: el precio de cada sorteo y cuántos se compran de una vez, como los da el servidor.
    prPaqUnidadT: "Cada sorteo que organizás",
    // La misma fila cuando el servicio cuenta el evento entero como uno.
    prPaqEventoT: "Cada evento, con todos sus premios",
    prPaqUnidadPrecio: "{usdc} dólares digitales",
    prPaqUnidadPrecio1: "Un dólar digital",
    prPaqRango: "Comprás de {minimo} a {maximo}.",
    prPaqRangoPaso: "Comprás de {minimo} a {maximo}, de a {paso}.",
    // Con la compra con QR a la vista: lo que se suma pagando con QR, con los dos montos del servidor (`recargoQr`).
    prPaqQr: "Pagando con el QR de tu banco, en bolivianos, se suman {primera} la primera vez y {siguientes} las siguientes. La primera vez incluye verificar tu identidad.",
    // terminos.html: qué se compra, a la vista, y lo demás plegado.
    tmCompraT: "Si comprás sorteos oficiales",
    tmCompraB:
      "Lo que comprás son sorteos oficiales, para sellar en el modo Oficial. Antes de pagar, la pantalla dice cuántos son, cuánto cuestan y por cuántos días valen, contados desde que llega tu pago. Cada sorteo oficial cubre un sorteo de hasta 50 ganadores, y uno de más ganadores usa 2. Si la red se encarece mucho, ese tope puede bajar a 20 ganadores, y lo decimos en esta página. No son saldo: no se retiran, no se transfieren y no se cambian por dinero. Participar en un sorteo sigue siendo gratis, siempre.",
    tmCompraEscribir: 'Para pedir una devolución o preguntar por un pago, escribinos a <a href="mailto:hola@tinkazo.app">hola@tinkazo.app</a> con la nota o el número de tu compra.',
    tmCompraMas: "Pagos, devoluciones y datos",
    tmCompraPago:
      "Pagás en dólares digitales (USDC), con los datos que te da la pantalla de pago. Lo que cuenta es lo que llega: si pagás desde un exchange, mandá el monto más su comisión. Si llega una parte, te damos los sorteos que alcanza a pagar y el resto lo completás con la misma nota. La compra queda completa cuando llega al menos el 95 % del total, porque algunas apps descuentan su comisión. Podemos cambiar los precios o pausar la venta, y lo que ya compraste se respeta, con sus días.",
    tmCompraPagoQr:
      "También podés pagar con el QR de tu banco, en bolivianos. Pagando con QR se suma lo que cuesta ese pago, y la pantalla lo dice antes de pagar: la primera vez es más, porque incluye verificar tu identidad. Esa compra queda hecha cuando llega también lo que se suma por el QR.",
    tmCompraDevolver:
      "Si mandaste sin la nota o con otra, te lo devolvemos a la cuenta desde la que pagaste. Lo que llega de más o dos veces se suma como sorteos, hasta 50 por pago, y lo que no alcanza para un sorteo o no se pudo sumar te lo devolvemos. Si dejaste a medias una compra que todavía no te dio ningún sorteo y no la vas a completar, te lo devolvemos. Si pagaste desde un exchange, te pedimos los datos para que llegue. Lo que ya compraste no se devuelve, salvo que algo falle de nuestro lado.",
    tmCompraDatos:
      "Al comprar, nuestro servicio guarda tu compra (cuántos sorteos, el monto, la nota y cuándo vence) junto al identificador que Pollar le da a tu cuenta. Si comprás en un aparato que sella con tu huella, tu cara o tu PIN, la compra queda a nombre de tu cuenta de Tinkazo, con el código de tu cuenta en lugar del de Pollar. De cada pago que llega guarda el monto, la cuenta desde la que se mandó y cuándo, para reconocerlo y poder devolverlo. Esos pagos quedan en Stellar, que es público.",
    tmCompraDatosQr:
      "Si pagás con QR, para verificar tu identidad y cambiar tus bolivianos, tu carnet, una foto de tu cara y tus datos van a Pollar, la empresa que mueve tu dinero, a Didit, que mira tu carnet y tu cara, y a Stereum, la casa de cambio. Tinkazo no los guarda ni los usa. De esa compra, nuestro servicio guarda lo que compraste, lo que se suma por el QR y en qué paso está.",
  },
  en: {
    prPaqT: "Live draws",
    prPaqAyuda: "You buy them from your account, in Live mode.",
    prPaqPrecio: "{sorteos} for {precio}",
    prPaqDias: "To use within {dias} days.",
    prPaqDia1: "To use within 1 day.",
    prPaqNada: "No Live draws are on sale right now.",
    prPaqSinRespuesta: "We can't show the prices right now. Try again later.",
    prPaqTerminos: "What you buy and how to ask for a refund",
    prPaqUnidadT: "Each draw you run",
    prPaqEventoT: "Each event, with all its prizes",
    prPaqUnidadPrecio: "{usdc} digital dollars",
    prPaqUnidadPrecio1: "One digital dollar",
    prPaqRango: "You buy from {minimo} to {maximo}.",
    prPaqRangoPaso: "You buy from {minimo} to {maximo}, in steps of {paso}.",
    prPaqQr: "Paying with your bank's QR, in bolivianos, adds {primera} the first time and {siguientes} after that. The first time includes verifying your identity.",
    tmCompraT: "If you buy Live draws",
    tmCompraB:
      "What you buy are Live draws, to seal in Live mode. Before you pay, the screen says how many they are, what they cost and for how many days they last, counted from when your payment arrives. Each Live draw covers a draw of up to 50 winners, and one with more winners uses 2. If the network gets much more expensive, that cap may drop to 20 winners, and we'll say so on this page. They aren't a balance: they can't be withdrawn, transferred or exchanged for money. Joining a draw is still always free.",
    tmCompraEscribir: 'To ask for a refund or about a payment, write to us at <a href="mailto:hola@tinkazo.app">hola@tinkazo.app</a> with the memo or the number of your purchase.',
    tmCompraMas: "Payments, refunds and data",
    tmCompraPago:
      "You pay in digital dollars (USDC), with the details the payment screen gives you. What counts is what arrives: if you pay from an exchange, send the amount plus its fee. If part of it arrives, we give you the draws it pays for and you complete the rest with the same memo. The purchase is complete once at least 95% of the total arrives, because some apps take a fee. We may change prices or pause sales, and what you already bought is kept, with its days.",
    tmCompraPagoQr:
      "You can also pay with your bank's QR, in bolivianos. Paying by QR adds what that payment costs, and the screen shows it before you pay: the first time it is more, because it includes verifying your identity. That purchase is done once what the QR adds arrives too.",
    tmCompraDevolver:
      "If you sent it without the memo or with a different one, we send it back to the account you paid from. What arrives on top or twice is added as draws, up to 50 per payment, and whatever doesn't reach a draw or couldn't be added, we send back. If you left a purchase half done that hasn't given you any draw yet and you won't complete it, we send it back. If you paid from an exchange, we'll ask for the details so it arrives. What you already bought isn't refunded, unless something fails on our side.",
    tmCompraDatos:
      "When you buy, our service stores your purchase (how many draws, the amount, the memo and when it expires) with the identifier Pollar gives your account. If you buy on a device that seals with your fingerprint, face or PIN, the purchase goes to your Tinkazo account, with your account's code instead of the one from Pollar. For each payment that arrives it stores the amount, the account it came from and when, to recognize it and be able to refund it. Those payments are on Stellar, which is public.",
    tmCompraDatosQr:
      "If you pay by QR, to verify your identity and exchange your bolivianos, your ID card, a photo of your face and your details go to Pollar, the company that moves your money, to Didit, which checks your ID card and face, and to Stereum, the currency exchange. Tinkazo doesn't keep or use them. For that purchase, our service stores what you bought, what the QR adds and which step it is at.",
  },
};

/**
 * Lo que no pasa por el diccionario y cambia con la compra: los datos para buscadores y la vista previa al compartir.
 * Cada página de la lista tiene que traerlos ya construida con la venta abierta (`CAMBIOS_ESTATICOS_CON_COBRO`).
 */
export const ESTATICOS_CON_COBRO: Readonly<Record<string, readonly string[]>> = {
  // `disambiguatingDescription` de la organización y de la aplicación.
  "index.html": [
    "Herramienta para elegir con justicia en eventos y clases. No vende participaciones: participar es gratis, siempre.",
  ],
  // La descripción, que es también la de la vista previa al compartir.
  "precios.html": [CON_COBRO.es.descPrecios as string],
  // La descripción y el pedido del final, en los dos idiomas.
  "sorteo-para-meetup.html": [CON_COBRO.es.descMeetup as string, "Nos ayudan a mejorar Tinkazo:", "They help us improve Tinkazo:"],
  // La respuesta de ¿Cuesta algo usarla? en los datos para buscadores (FAQPage), que repite la que se ve (`rulF3B`).
  "ruleta-de-nombres.html": [`"text":"${CON_COBRO.es.rulF3B as string}"`],
};

/** La respuesta de `rulF3B` como está hoy en el HTML de la ruleta: en el párrafo de la página y en el FAQPage de los datos para buscadores. */
const RULF3B_DE_HOY =
  "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre. " +
  "Si tu gente se anota sola, con un QR y tu marca, pagás un precio fijo, como dice la página Precios.";

/**
 * Lo que el HTML de origen dice hoy y cambia al construir con la venta abierta, en todas las páginas donde esté: cada par es
 * lo de hoy y lo nuevo, que es lo de `ESTATICOS_CON_COBRO`. Lo de hoy es el diccionario de hoy (sus pruebas lo fijan): si
 * cambia una página, el par se revisa. El título y la descripción de la portada no están: dicen que participar es gratis, que
 * vale igual con la compra.
 */
export const CAMBIOS_ESTATICOS_CON_COBRO: ReadonlyArray<readonly [string, string]> = [
  [
    "Herramienta para elegir con justicia en eventos y clases. Participar es gratis, siempre. No vende participaciones ni paquetes de sorteos.",
    (ESTATICOS_CON_COBRO["index.html"] as readonly string[])[0] as string,
  ],
  [
    "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis, y una empresa paga un precio fijo por sorteo.",
    CON_COBRO.es.descPrecios as string,
  ],
  [
    "Sorteá en tu meetup con pantalla grande y un resultado que cualquiera puede comprobar desde su celular. Pegá la lista o subí la de Luma. Es gratis.",
    CON_COBRO.es.descMeetup as string,
  ],
  ["Nos ayudan a seguir ofreciendo Tinkazo gratis:", "Nos ayudan a mejorar Tinkazo:"],
  ["They help us keep Tinkazo free:", "They help us improve Tinkazo:"],
  // El FAQPage de la ruleta: el diccionario cambia el párrafo, pero los datos para buscadores no pasan por él.
  [RULF3B_DE_HOY, CON_COBRO.es.rulF3B as string],
];

/**
 * El cupón como forma de pasar de los primeros sorteos oficiales a más: con la compra se paga cada sorteo. Está en el modo
 * Oficial de hoy (`PARA_MAS_CON_COBRO`), en el párrafo de cada página y también en los datos para buscadores de la ruleta.
 */
export const FRASES_DEL_CUPON_PARA_MAS: readonly RegExp[] = [/Para más, usá un cupón/, /For more, use a coupon/i];

/**
 * Lo que dicen hoy las páginas y deja de ser cierto con la compra: que es gratis para todos, que los precios se
 * publican pronto, que avisamos antes de cobrar y que no se venden paquetes, que para más se usa un cupón, y el título y las
 * descripciones que dicen que Tinkazo es gratis sin decir para quién. La nota del logo (te avisamos antes de cobrarlos)
 * habla de los planes que todavía no existen, y sigue valiendo.
 */
export const FRASES_SIN_COBRO: readonly RegExp[] = [
  /muy pronto/,
  /very soon/i,
  /antes de cobrar(?!los)/,
  /before we charge/i,
  /ni paquetes de sorteos/,
  /Hoy (Tinkazo )?es gratis|Hoy Tinkazo no cobra/,
  /Today Tinkazo is free|Tinkazo is free today|free for everyone today|charges nothing for now/i,
  /sorteo verificable y gratis/,
  /número público\. Gratis\./,
  /subí la de Luma\. Es gratis\./,
  /seguir ofreciendo Tinkazo gratis/,
  /keep Tinkazo free/i,
  ...FRASES_DEL_CUPON_PARA_MAS,
];

/** Un texto para buscarlo tal como está adentro de una expresión: `errAnchor.porteroSinAlta` lleva un punto, no cualquier letra. */
const escaparRegExp = (texto: string): string => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * El HTML de una página con la compra abierta, como sale al construir (`vite.config.ts`, solo con la venta abierta a todos):
 * lo de cada `<template data-con-cobro>` fuera del template, cada clave de `textos` con su texto nuevo en español (por
 * defecto, `textosConCobro(fecha)`), y lo que no pasa por el diccionario cambiado (`CAMBIOS_ESTATICOS_CON_COBRO`). Lo del
 * QR del banco (`data-con-qr`) queda escondido salvo con `qr`. Sin nada de eso, igual. Aplicarlo dos veces no cambia nada.
 */
export function conCobroEnLaPagina(html: string, o: { textos?: Readonly<Record<string, string>>; fecha?: string | null; qr?: boolean } = {}): string {
  const textos = o.textos ?? textosConCobro(o.fecha === undefined ? FECHA_DEL_COBRO : o.fecha).es;
  let t = html.replace(/<template data-con-cobro>([\s\S]*?)<\/template>/g, "$1");
  for (const [clave, v] of Object.entries(textos)) {
    const k = escaparRegExp(clave);
    t = t.replace(new RegExp(`(data-i="${k}">)[^<]*(<)`, "g"), (_m, a: string, b: string) => `${a}${v}${b}`);
    t = t.replace(new RegExp(`(data-i-html="${k}">)[\\s\\S]*?(</(?:p|li|span|div)>)`, "g"), (_m, a: string, b: string) => `${a}${v}${b}`);
  }
  for (const [antes, despues] of CAMBIOS_ESTATICOS_CON_COBRO) t = t.split(antes).join(despues);
  if (o.qr) t = t.replace(/\bdata-con-qr hidden\b/g, "data-con-qr");
  return t;
}

/**
 * Lo que dicen hoy las páginas y deja de ser cierto cuando el sitio abre en Oficial para todos: que el modo Oficial es
 * gratis con el cupón de tu evento. Con el regalo de los primeros sorteos nadie necesita un cupón para entrar, y el
 * cupón queda para sumar más. No toca lo que se guarda al canjear un cupón ni el registro de equipos con cupón, que
 * siguen valiendo.
 */
export const FRASES_CUPON_DE_ENTRADA: readonly RegExp[] = [/cup[oó]n de tu evento/i, /coupon from your event/i];

/** Las páginas que ve primero quien llega al sitio en Oficial, y que no pueden pedirle un cupón para entrar. */
export const PAGINAS_SIN_CUPON_DE_ENTRADA: readonly string[] = ["precios.html", "terminos.html", "index.html", "como-funciona.html"];

/**
 * Lo que frena la publicación de producción que abre en Oficial (`VITE_STELLAR_NETWORK` en `mainnet` u `oficial`): que
 * esas páginas todavía digan que Oficial es gratis con el cupón de tu evento. Fuera de producción o sin la variable en
 * Oficial nunca frena: sin la variable, el sitio abre en Prueba y esas páginas dicen la verdad.
 */
export function problemasDeLasPaginasEnOficial(env: Record<string, string | undefined>, paginas: Readonly<Record<string, string>>): string[] {
  if (env.VERCEL_ENV !== "production" || parseModeValue(env.VITE_STELLAR_NETWORK) !== "mainnet") return [];
  const problemas: string[] = [];
  for (const pagina of PAGINAS_SIN_CUPON_DE_ENTRADA) {
    const html = paginas[pagina];
    if (html === undefined) continue;
    for (const frase of FRASES_CUPON_DE_ENTRADA) {
      if (frase.test(html)) problemas.push(`${pagina} todavía dice que el modo Oficial pide el cupón de tu evento (${frase.source}).`);
    }
  }
  return problemas;
}

/**
 * Lo que dicen las páginas y los diccionarios desde que prometen el regalo de bienvenida: los primeros 3 sorteos
 * oficiales gratis. El diccionario del modo Oficial se aplica siempre que haya contrato en la red real, no cuando el sitio
 * abre en Oficial, así que estas frases se leen en producción apenas se publican, aunque el sitio siga abriendo en Prueba.
 */
export const FRASES_DEL_REGALO: readonly RegExp[] = [/3 sorteos oficiales gratis/i, /first 3 Live draws for free/i, /3 free Live draws/i];

/**
 * Lo que frena la publicación de producción que promete el regalo antes de que el portero lo dé: una frase del regalo en
 * `textos` (las páginas de la raíz y las fuentes de los diccionarios, por nombre) sin `VITE_REGALO=1`, que se pone recién
 * con el regalo desplegado y probado. Con `VITE_REGALO=1` pide también `VITE_ALTA=1`, porque los sorteos gratis se
 * reciben en el paso de la cuenta. Fuera de producción nunca frena: las vistas previas y la CI sirven para probarlo.
 */
export function problemasDelRegaloSinDar(env: Record<string, string | undefined>, textos: Readonly<Record<string, string>>): string[] {
  if (env.VERCEL_ENV !== "production") return [];
  if (env.VITE_REGALO === "1") {
    return env.VITE_ALTA === "1" ? [] : ["VITE_REGALO=1 pide VITE_ALTA=1: los sorteos gratis se reciben en el paso de la cuenta."];
  }
  const problemas: string[] = [];
  for (const [nombre, texto] of Object.entries(textos)) {
    const frase = FRASES_DEL_REGALO.find((f) => f.test(texto));
    if (frase) problemas.push(`${nombre} promete los sorteos oficiales gratis (${frase.source}) sin VITE_REGALO=1, que va con el regalo desplegado.`);
  }
  return problemas;
}

/**
 * El gratis por mes (issue 358): cada cuenta puede recibir sus sorteos oficiales gratis una vez por mes de Bolivia. Los de la
 * primera vez valen 60 días, como siempre. Los de cada mes siguiente hay que pedirlos, valen hasta fin de mes y los que no se
 * usan no pasan al mes siguiente. El portero lo da con `GRATIS_MES=1`. El sitio lo dice solo con su propia compuerta,
 * `VITE_GRATIS_MES=1`, que se pone recién con el portero desplegado y probado. Apagada, el sitio dice lo de hoy (los primeros
 * 3 sorteos, que valen 60 días). Prendida, dice el gratis por mes en todo:
 *
 * - `TEXTOS_GRATIS_MES`: las claves del paso de la cuenta, del cupo y de la hoja del modo, con el número del servidor en `{n}`.
 * - `cambiosDelGratisMes(n)`: las frases de las páginas y de los términos, cambiadas donde estén (`conGratisMes`). Se aplican
 *   al diccionario (`aplicarGratisMes`, al final de `i18n.ts`) y al HTML de las páginas al construir (`vite.config.ts`), así
 *   lo que se ve antes de que cargue el JavaScript y lo que leen los buscadores dice lo mismo. El HTML de origen no cambia.
 * - `valoresDelGratisMes(n)`: los textos que cambian enteros, solo si dicen exactamente lo de hoy (la tarjeta Organizar de
 *   precios.html). Con la compra prendida el número dice lo mismo y cambia igual, y su línea la cambia `cambiosDelGratisMes`.
 * - La fecha de los términos (`tmMore4`), con `FECHA_DEL_GRATIS_MES`. Sin ella la publicación de producción con la compuerta
 *   no sale (`problemasDelGratisMes`). Con la compra prendida y su fecha puesta, los términos nombran las dos fechas.
 *
 * Ningún texto nuevo nombra el regalo ni la bienvenida. El número de las páginas (`n`) sale de `VITE_GRATIS_MES_SORTEOS`, que
 * tiene que ser el `BIENVENIDA_SORTEOS` del portero: sin ella, o mal escrita, la compuerta queda apagada y el build no sale
 * (`problemasDelNumeroDelGratisMes`). El portero tiene un tope de personas por mes (`GRATIS_MES_TOPE`), así que los textos que
 * prometen los sorteos de cada mes dicen que es mientras haya lugar.
 */

/**
 * El día en que se prende el gratis por mes en el sitio, que es desde cuando valen los términos con él (AAAA-MM-DD). `null`
 * mientras no se decide: la fecha de los términos queda la de hoy y la publicación de producción con `VITE_GRATIS_MES=1` no sale.
 */
export const FECHA_DEL_GRATIS_MES: string | null = "2026-11-30";

/** Bolivia está en UTC-4 todo el año, sin horario de verano. */
const DESFASE_BOLIVIA_MS = 4 * 3_600_000;

/** El mes de Bolivia de un instante, `AAAA-MM`: el mismo con que el portero cuenta el gratis por mes. */
export function mesDeBolivia(ms: number): string {
  return new Date(ms - DESFASE_BOLIVIA_MS).toISOString().slice(0, 7);
}

/** El primer instante (ms UTC) del mes de Bolivia que sigue a `ms`: el 1 a las 00:00 de La Paz, o sea las 04:00 UTC. */
export function inicioDelMesQueVieneDeBolivia(ms: number): number {
  const d = new Date(ms - DESFASE_BOLIVIA_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) + DESFASE_BOLIVIA_MS;
}

/** Lo más que dice un build en `VITE_GRATIS_MES_SORTEOS`. */
export const MAX_SORTEOS_GRATIS_MES = 10;

/**
 * Cuántos sorteos dicen las páginas que se reciben cada mes: `VITE_GRATIS_MES_SORTEOS`, un entero de 1 a
 * `MAX_SORTEOS_GRATIS_MES` escrito tal cual, el mismo `BIENVENIDA_SORTEOS` del portero. `null` si falta o está mal escrita.
 */
export function sorteosDelGratisMes(env?: Record<string, unknown>): number | null {
  const e = env ?? entornoDelBuild();
  const v = e.VITE_GRATIS_MES_SORTEOS;
  if (typeof v !== "string" || !/^[1-9]\d?$/.test(v)) return null;
  const n = Number(v);
  return n <= MAX_SORTEOS_GRATIS_MES ? n : null;
}

/** El gratis por mes en este build: `VITE_GRATIS_MES=1` con su número bien escrito. Sin el número, apagado (y el build no sale). */
export function gratisMesEnElBuild(env?: Record<string, unknown>): boolean {
  const e = env ?? entornoDelBuild();
  return e.VITE_GRATIS_MES === "1" && sorteosDelGratisMes(e) !== null;
}

/**
 * Lo que frena todo build (no solo el de producción) con la compuerta del gratis por mes sin su número: `VITE_GRATIS_MES=1`
 * sin `VITE_GRATIS_MES_SORTEOS` de 1 a 10. Sin la compuerta nunca frena.
 */
export function problemasDelNumeroDelGratisMes(env: Record<string, string | undefined>): string[] {
  if (env.VITE_GRATIS_MES !== "1" || sorteosDelGratisMes(env) !== null) return [];
  return [
    `VITE_GRATIS_MES=1 pide VITE_GRATIS_MES_SORTEOS, un entero de 1 a ${MAX_SORTEOS_GRATIS_MES} igual a BIENVENIDA_SORTEOS del portero: es el número que dicen las páginas.`,
  ];
}

/** Las variables del portero de la red principal que mira el gratis por mes, en `[env.mainnet.vars]` de su `wrangler.toml`. */
export const VARIABLES_DEL_PORTERO_DEL_GRATIS_MES: readonly string[] = ["GRATIS_MES", "BIENVENIDA_SORTEOS"];

/**
 * Lo que frena la publicación de producción con el gratis por mes si el portero de la red principal, como está en
 * `workers/patrocinio/wrangler.toml` (`[env.mainnet.vars]`), no da lo que dicen las páginas: `GRATIS_MES` tiene que ser
 * `"1"` y `BIENVENIDA_SORTEOS` igual a `VITE_GRATIS_MES_SORTEOS`. `portero` son esas variables leídas del archivo, o `null`
 * si no se pudo leer. Sin la compuerta o fuera de producción nunca frena: las vistas previas prueban el sitio antes.
 */
export function problemasDelGratisMesConElPortero(env: Record<string, string | undefined>, portero: Readonly<Record<string, string>> | null): string[] {
  if (env.VERCEL_ENV !== "production" || !gratisMesEnElBuild(env)) return [];
  const donde = "[env.mainnet.vars] de workers/patrocinio/wrangler.toml";
  if (portero === null) return [`VITE_GRATIS_MES=1 pide comparar con el portero en ${donde}, y el archivo no se pudo leer.`];
  const problemas: string[] = [];
  if (portero.GRATIS_MES !== "1") {
    problemas.push(`VITE_GRATIS_MES=1 pide GRATIS_MES = "1" en ${donde}: el portero tiene que dar los sorteos de cada mes antes de que el sitio los prometa.`);
  }
  if (portero.BIENVENIDA_SORTEOS !== String(sorteosDelGratisMes(env))) {
    problemas.push(`VITE_GRATIS_MES_SORTEOS tiene que ser igual a BIENVENIDA_SORTEOS en ${donde}: es el número que dicen las páginas.`);
  }
  return problemas;
}

/** Las claves del paso, del cupo y de la hoja del modo con el gratis por mes. `{n}` es el número que manda el servidor. */
export const TEXTOS_GRATIS_MES: Textos = {
  es: {
    altaBienvenida: "Organizá {n} sorteos oficiales gratis cada mes, mientras haya lugar.",
    altaBienvenidaLlena: "Ahora no hay sorteos gratis para dar.",
    cupoOfRegaloListo: "Ya podés recibir tus {n} sorteos gratis de este mes.",
    cupoOfRegaloYa: "Los sorteos gratis de este mes ya los recibiste.",
    modeOfficialBodyRegalo: "Para los sorteos que cuentan. Organizás {n} gratis cada mes, mientras haya lugar.",
  },
  en: {
    altaBienvenida: "Run {n} Live draws for free every month, while there's room.",
    altaBienvenidaLlena: "There are no free draws to give right now.",
    cupoOfRegaloListo: "Your {n} free Live draws for this month are ready.",
    cupoOfRegaloYa: "You already got this month's free Live draws.",
    modeOfficialBodyRegalo: "For the draws that count. Run {n} for free every month, while there's room.",
  },
};

type Cambios = { es: ReadonlyArray<readonly [string, string]>; en: ReadonlyArray<readonly [string, string]> };

/**
 * Las frases de hoy y las del gratis por mes con `n` sorteos, en el orden en que se cambian. Las de hoy están tal cual en el
 * diccionario y en el HTML. Las que prometen los sorteos de cada mes dicen que es mientras haya lugar: el portero tiene un
 * tope de personas por mes. La de la descripción de Precios cabe en los 160 caracteres de una descripción, y por eso dice hasta.
 *
 * Las que cuentan los gratis dicen cuántas veces, y no cuántos sorteos ni cuántos eventos: la portada, Cómo funciona, la
 * ruleta y las descripciones de los buscadores van fijas y no le preguntan al portero si cuenta el evento entero como uno.
 * Así son ciertas de las dos formas. Precios y Términos sí le preguntan, y ahí pasan a decir eventos
 * (`evento-en-las-paginas.ts`).
 */
export function cambiosDelGratisMes(n: number): Cambios {
  return {
    es: [
      // La descripción de Precios sin el cobro a las empresas configurado (`comision-en-textos.ts`), entera y antes que las frases generales:
      // con ellas pasaría de 160 caracteres con 10 sorteos. Con el cobro, la frase de más abajo.
      [
        "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Mirá qué incluye cada sorteo.",
        `Participar y comprobar es gratis, siempre. Quien organiza puede hacerlo gratis ${n} veces cada mes, mientras haya lugar. Para más, usá un cupón.`,
      ],
      ["Organizá tus primeros 3 sorteos oficiales gratis.", `Organizá gratis ${n} veces cada mes, mientras haya lugar.`],
      [
        "Los 3 sorteos oficiales gratis se dan una sola vez por persona y valen 60 días desde que los recibís.",
        `La primera vez, tus ${n} sorteos oficiales gratis valen 60 días. Después, cada mes, mientras haya lugar, podés recibir ${n} más, que valen hasta fin de mes, a la hora de Bolivia. Si los pedís en las últimas 24 horas del mes, son los del mes siguiente.`,
      ],
      // Quien prepara su aparato recibe los de cada mes por ese camino, y nunca también por la cuenta de siempre (un solo camino
      // por persona, `docs/operacion.md`, El gratis por mes).
      [
        "Los sorteos oficiales gratis te llegan por un solo camino, al preparar tu aparato o con tu cuenta de siempre, nunca por los dos.",
        "Los sorteos oficiales gratis te llegan por un solo camino, al preparar tu aparato o con tu cuenta de siempre, nunca por los dos, y los de cada mes los pedís por ese mismo camino, con un botón, mientras haya lugar.",
      ],
      ["Para darte tus 3 sorteos oficiales gratis una sola vez, ese servicio", `Para darte tus ${n} sorteos oficiales gratis de cada mes, ese servicio`],
      // Con el gratis por mes la misma persona los recibe cada mes: lo que se evita es darlos dos veces en el mismo mes. El freno de
      // la conexión cuenta solo los primeros (las renovaciones no lo gastan, `Personas.darRegalo`).
      ["Para no darlos dos veces a la misma persona", "Para no darlos dos veces en el mismo mes a la misma persona"],
      ["evita dar dos veces los sorteos gratis", "evita dar los sorteos gratis dos veces en el mismo mes"],
      ["cuántas veces se dan los sorteos gratis por día", "cuántas veces se dan por día los primeros sorteos gratis"],
      // La descripción de Precios con la compra, como en inglés: en español la frase general ya cabe en los 160 caracteres.
      [
        "Quien organiza tiene sus primeros 3 sorteos oficiales gratis. Para más, paga cada uno que organiza.",
        `Quien organiza puede hacerlo gratis ${n} veces cada mes, mientras haya lugar. Para más, paga cada vez.`,
      ],
      ["Quien organiza tiene sus primeros 3 sorteos oficiales gratis.", `Quien organiza puede hacerlo gratis ${n} veces cada mes, mientras haya lugar.`],
      [
        "Quien organiza tiene sus primeros 3 sorteos oficiales gratis, y una empresa paga un precio fijo por sorteo.",
        `Quien organiza puede hacerlo gratis hasta ${n} veces por mes, y una empresa paga un precio fijo por sorteo.`,
      ],
      // La tarjeta Organizar con la compra (`CON_COBRO.prCardOrganizeLine`).
      ["Tus primeros sorteos oficiales. Después, pagás cada uno.", "Sorteos oficiales que pedís cada mes, mientras haya lugar. Para más, pagás cada uno."],
    ],
    en: [
      [
        "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free. For more, use a coupon. See what each draw includes.",
        `Taking part and checking a draw are always free. Organizers can run them for free ${n} times a month, while there's room. For more, use a coupon.`,
      ],
      ["Run your first 3 Live draws for free.", `Run your draws for free ${n} times a month, while there's room.`],
      [
        "The 3 free Live draws are given only once per person and last 60 days from when you get them.",
        `Your first ${n} free Live draws last 60 days. After that, each month, while there's room, you can get ${n} more, which last until the end of the month, Bolivia time. If you ask for them in the last 24 hours of a month, they are next month's.`,
      ],
      [
        "Your free Live draws come through one path only, when you set up your device or with your usual account, never both.",
        "Your free Live draws come through one path only, when you set up your device or with your usual account, never both, and you ask for the monthly ones that same way, with a button, while there's room.",
      ],
      ["To give you your 3 free Live draws only once, that service", `To give you your ${n} free Live draws each month, that service`],
      ["To avoid giving them twice to the same person", "To avoid giving them twice in the same month to the same person"],
      ["avoid giving the free draws twice.", "avoid giving the free draws twice in the same month."],
      ["how many times the free draws are given per day", "how many times the first free draws are given per day"],
      // La descripción de Precios con la compra (`CON_COBRO.descPrecios`), antes que la frase general: con ella pasaría de 160
      // caracteres con 10 sorteos. Esta frase está solo ahí, así que sin la compra nada cambia.
      [
        "Organizers run their first 3 Live draws for free. For more, they pay for each one they run.",
        `Organizers can run them for free ${n} times a month, while there's room. For more, they pay each time.`,
      ],
      ["Organizers run their first 3 Live draws for free.", `Organizers can run them for free ${n} times a month, while there's room.`],
      [
        "Organizers run their first 3 Live draws for free, and a company pays one fixed price per draw.",
        `Organizers can run them for free up to ${n} times a month, and a company pays one fixed price per draw.`,
      ],
      ["Your first Live draws. After that, you pay for each one.", "Live draws you ask for each month, while there's room. For more, you pay for each one."],
    ],
  };
}

type Valores = { es: Readonly<Record<string, readonly [string, string]>>; en: Readonly<Record<string, readonly [string, string]>> };

/**
 * Los textos de la tarjeta Organizar de precios.html con el gratis por mes de `n` sorteos: cambian enteros, solo si dicen
 * exactamente lo de hoy. Así el número grande y su línea dicen lo mismo que `prNote`, sin repetir su frase. Dicen solo lo que se obtiene: para más está el botón de abajo.
 */
export function valoresDelGratisMes(n: number): Valores {
  return {
    es: {
      prCardOrganizeFree: ["3 gratis", `${n} gratis por mes`],
      prCardOrganizeLine: ["Tus primeros sorteos oficiales, y después con un cupón.", "Sorteos oficiales que pedís cada mes, mientras haya lugar."],
    },
    en: {
      prCardOrganizeFree: ["3 free", `${n} free a month`],
      prCardOrganizeLine: ["Your first Live draws, and after that with a coupon.", "Live draws you ask for each month, while there's room."],
    },
  };
}

/** Una fecha como la escriben los términos («1 de diciembre de 2026», «December 1, 2026») en AAAA-MM-DD, o `null`. */
function fechaEscrita(texto: string, idioma: "es" | "en"): string | null {
  const m = idioma === "es" ? /^(\d{1,2}) de ([a-z]+) de (\d{4})$/.exec(texto) : /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(texto);
  if (!m) return null;
  const [d, mes, a] = idioma === "es" ? [m[1], MESES_ES.indexOf(m[2] as string), m[3]] : [m[2], MESES_EN.indexOf(m[1] as string), m[3]];
  return mes < 0 ? null : `${a}-${String(mes + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Un texto con las frases del gratis por mes de `n` sorteos en lugar de las de hoy: las de `cambiosDelGratisMes`, la tarjeta
 * Organizar en el HTML (`data-i="clave">texto<`) y, con `fecha` (AAAA-MM-DD), la fecha de los términos, sea la del modo
 * Oficial o la de la compra. Sin ninguna frase de hoy, igual. Aplicarlo dos veces no cambia nada.
 */
export function conGratisMes(texto: string, idioma: "es" | "en", n: number, fecha: string | null = FECHA_DEL_GRATIS_MES): string {
  let t = cambiosDelGratisMes(n)[idioma].reduce((acc, [antes, despues]) => acc.split(antes).join(despues), texto);
  for (const [clave, [antes, despues]] of Object.entries(valoresDelGratisMes(n)[idioma])) {
    t = t.split(`data-i="${clave}">${antes}<`).join(`data-i="${clave}">${despues}<`);
  }
  return fechaDeLosTerminos(fecha) ? conLoSumado(t, idioma, { sumado: "gratis", fecha: fecha as string }) : t;
}

/**
 * Un texto de los términos con una cosa más en la frase de la vigencia, con su día. Vuelve a ordenar lo sumado: la fecha de arriba es
 * siempre la más nueva, se sume en el orden que se sume. Si ya la nombra, o no trae la frase, queda como está.
 */
export function conLoSumado(texto: string, idioma: "es" | "en", hecho: HechoDeLaVigencia): string {
  return texto.replace(FRASE_DE_LA_VIGENCIA[idioma], (frase: string) => {
    const hechos = hechosDeLaFrase(idioma, frase);
    return hechos.some((h) => h.sumado === hecho.sumado) ? frase : vigenciaDeLosTerminos(idioma, [...hechos, hecho]);
  });
}

/** El HTML de una página con el gratis por mes. También las frases en inglés, por si una página trae alguna fija. */
export function conGratisMesEnLaPagina(html: string, n: number, fecha: string | null = FECHA_DEL_GRATIS_MES): string {
  return conGratisMes(conGratisMes(html, "es", n, fecha), "en", n, fecha);
}

/**
 * Pone el gratis por mes en un diccionario entero: las frases en cada texto y las claves de `TEXTOS_GRATIS_MES` encima. Solo
 * toca lo que cambia. Un texto que se arma al leerlo (un `get`, como `yaEntraste`) no se puede escribir: si dice una frase
 * de hoy, se envuelve para que la cambie cada vez que se lee, y si no, queda como está.
 */
export function aplicarGratisMes(T: Record<"es" | "en", Record<string, unknown>>, n: number, fecha: string | null = FECHA_DEL_GRATIS_MES): void {
  const valores = valoresDelGratisMes(n);
  for (const idioma of ["es", "en"] as const) {
    const d = T[idioma];
    const cambiar = (v: string): string => conGratisMes(v, idioma, n, fecha);
    for (const clave of Object.keys(d)) {
      const desc = Object.getOwnPropertyDescriptor(d, clave);
      if (!desc) continue;
      if (desc.get) {
        const leer = desc.get;
        const ahora: unknown = leer.call(d);
        if (typeof ahora !== "string" || cambiar(ahora) === ahora || !desc.configurable) continue;
        Object.defineProperty(d, clave, {
          configurable: true,
          enumerable: desc.enumerable ?? true,
          get: () => {
            const v: unknown = leer.call(d);
            return typeof v === "string" ? cambiar(v) : v;
          },
        });
        continue;
      }
      if (typeof desc.value !== "string") continue;
      const nuevo = cambiar(desc.value);
      if (nuevo !== desc.value && desc.writable) d[clave] = nuevo;
    }
    // La tarjeta Organizar: solo si dice exactamente lo de hoy (con la compra, la línea la cambia `cambiosDelGratisMes`).
    for (const [clave, [antes, despues]] of Object.entries(valores[idioma])) {
      const desc = Object.getOwnPropertyDescriptor(d, clave);
      if (desc?.value === antes && desc.writable) d[clave] = despues;
    }
    for (const [clave, texto] of Object.entries(TEXTOS_GRATIS_MES[idioma])) {
      const desc = Object.getOwnPropertyDescriptor(d, clave);
      if (desc && !desc.writable && !desc.set) Object.defineProperty(d, clave, { configurable: true, enumerable: true, writable: true, value: texto });
      else d[clave] = texto;
    }
  }
}

/** Lo que dicen las páginas con el gratis por mes. No puede salir a producción sin `VITE_GRATIS_MES=1`. */
export const FRASES_DEL_GRATIS_MES: readonly RegExp[] = [/sorteos oficiales gratis cada mes/i, /Live draws for free every month/i, /gratis (?:hasta )?\d+ veces (?:cada|por) mes/i, /for free (?:up to )?\d+ times a month/i];

/**
 * Lo que frena la publicación de producción del gratis por mes a medio poner: `VITE_GRATIS_MES=1` sin `VITE_REGALO=1` (los
 * sorteos gratis se reciben en el paso de la cuenta, con el regalo ya dado) o sin `FECHA_DEL_GRATIS_MES` (los términos
 * cambian y tienen que decir desde qué día valen), o una frase del gratis por mes escrita en
 * `textos` (las páginas de la raíz y las fuentes de los diccionarios) sin `VITE_GRATIS_MES=1`. Con la compra prendida y
 * `FECHA_DEL_COBRO` puesta, los términos que se publican son los de la compra: tienen que nombrar las dos fechas, la de la
 * compra y la del gratis por mes. Fuera de producción nunca frena.
 */
export function problemasDelGratisMes(
  env: Record<string, string | undefined>,
  textos: Readonly<Record<string, string>>,
  fecha: string | null = FECHA_DEL_GRATIS_MES,
  fechaCobro: string | null = FECHA_DEL_COBRO,
): string[] {
  if (env.VERCEL_ENV !== "production") return [];
  if (gratisMesEnElBuild(env)) {
    const problemas: string[] = [];
    if (env.VITE_REGALO !== "1") problemas.push("VITE_GRATIS_MES=1 pide VITE_REGALO=1: los sorteos gratis se reciben en el paso de la cuenta.");
    const f = fechaDeLosTerminos(fecha);
    if (!f) {
      problemas.push("Falta FECHA_DEL_GRATIS_MES en src/alta-textos-con-cobro.ts (AAAA-MM-DD): los términos con el gratis por mes dicen desde qué día valen.");
    }
    const cobro = fechaDeLosTerminos(fechaCobro);
    const n = sorteosDelGratisMes(env);
    if (f && cobro && n !== null && cobroEnElBuild(env)) {
      const conCompra = textosConCobro(fechaCobro);
      for (const idioma of ["es", "en"] as const) {
        const final = conGratisMes(conCompra[idioma].tmMore4 ?? "", idioma, n, fecha);
        if (!final.includes(SUMADO[idioma].gratis) || !final.includes(f[idioma]) || !final.includes(cobro[idioma])) {
          problemas.push(`Los términos con la compra (${idioma}) no nombran las dos fechas: FECHA_DEL_COBRO y FECHA_DEL_GRATIS_MES (vigenciaDeLosTerminos).`);
        }
      }
    }
    return problemas;
  }
  const problemas: string[] = [];
  for (const [nombre, texto] of Object.entries(textos)) {
    const frase = FRASES_DEL_GRATIS_MES.find((f) => f.test(texto));
    if (frase) problemas.push(`${nombre} promete el gratis por mes (${frase.source}) sin VITE_GRATIS_MES=1, que va con el portero ya desplegado.`);
  }
  return problemas;
}

/**
 * Lo que frena la publicación de producción con la compra abierta para todos: que el HTML, como sale construido
 * (`conCobroEnLaPagina`), todavía diga lo de antes. Recibe el entorno del build (`VITE_*` y `VERCEL_ENV`), las páginas de
 * la raíz ya construidas (nombre y HTML) y, si no son los de `textosConCobro(fecha)`, los textos nuevos de cada clave (la
 * respuesta de la portada con el costo del retiro). Vacío: puede salir. Fuera de producción, con la compra apagada o con
 * la venta en piloto (sin `VITE_VENTA_ABIERTA=1`), nunca frena: las vistas previas sirven para la prueba de la compra, y en
 * piloto nadie sin la marca ve la compra.
 */
export function problemasDeLasPaginasConCobro(
  env: Record<string, string | undefined>,
  paginas: Readonly<Record<string, string>>,
  fecha: string | null = FECHA_DEL_COBRO,
  nuevos: Readonly<Record<string, string>> = textosConCobro(fecha).es,
): string[] {
  if (env.VERCEL_ENV !== "production" || env.VITE_ALTA !== "1" || !banderasDeVenta(env).pago || !ventaAbiertaATodos(env)) return [];
  const problemas: string[] = [];
  if (!fechaDeLosTerminos(fecha)) problemas.push("Falta FECHA_DEL_COBRO en src/alta-textos-con-cobro.ts: los términos con la compra dicen desde qué día valen.");
  for (const [pagina, html] of Object.entries(paginas)) {
    if (/<template\b[^>]*\bdata-con-cobro\b/.test(html)) problemas.push(`${pagina} todavía trae lo de la compra adentro de <template data-con-cobro>: sale del template al construir (conCobroEnLaPagina).`);
    for (const [clave, texto] of Object.entries(nuevos)) {
      for (const atributo of ["data-i", "data-i-html"]) {
        if (html.includes(`${atributo}="${clave}"`) && !html.includes(`${atributo}="${clave}">${texto}<`)) problemas.push(`${pagina}: ${atributo}="${clave}" tiene que traer el texto de textosConCobro().`);
      }
    }
    for (const frase of FRASES_SIN_COBRO) if (frase.test(html)) problemas.push(`${pagina} todavía dice algo que deja de ser cierto con la compra (${frase.source}).`);
    for (const texto of ESTATICOS_CON_COBRO[pagina] ?? []) if (!html.includes(texto)) problemas.push(`${pagina} no trae el texto de ESTATICOS_CON_COBRO: ${texto.slice(0, 60)}`);
  }
  return problemas;
}

/** Las variables del portero de la red principal que mira la venta por unidad, en `[env.mainnet.vars]` de su `wrangler.toml`. */
export const VARIABLES_DEL_PORTERO_DE_LA_VENTA: readonly string[] = ["PRECIOS", "ALTAS_PAGO"];

/**
 * ¿`PRECIOS` del portero es exactamente un producto, el de la venta por unidad (`sorteo:<monto>:1:<días>`), escrito como lo
 * lee `leerPrecios` de `workers/patrocinio/src/config.ts`? Sin `alta` ni `p10`: las páginas dicen que cada sorteo se paga y
 * vale un año, y con paquetes mezclados eso sería falso. El monto no se compara: sale siempre del servidor.
 */
function soloLaVentaPorUnidad(precios: string | undefined): boolean {
  const m = /^sorteo:(\d{1,6})(?:\.(\d{1,7}))?:(\d{1,4}):(\d{1,4})$/.exec((precios ?? "").trim());
  if (!m) return false;
  const monto = Number(m[1]) * 10_000_000 + Number((m[2] ?? "").padEnd(7, "0"));
  const dias = Number(m[4]);
  return monto > 0 && Number(m[3]) === 1 && dias >= 1 && dias <= 3650;
}

/**
 * Lo que frena la publicación de producción con la venta abierta a todos (las mismas condiciones que
 * `problemasDeLasPaginasConCobro`) si el portero de la red principal, como está en `workers/patrocinio/wrangler.toml`
 * (`[env.mainnet.vars]`), todavía no vende por unidad: `PRECIOS` tiene que ser el producto por unidad solo, y `ALTAS_PAGO`
 * tiene que ser `"1"`. Así el sitio no promete la venta antes de que el portero la haga. `portero` son esas variables leídas
 * del archivo, o `null` si no se pudo leer. Fuera de producción, sin la compra o con la venta en piloto nunca frena: las
 * vistas previas y la CI sirven para probarla, y el sitio de hoy sale igual. Ningún mensaje escribe el valor de una variable.
 */
export function problemasDeLaVentaConElPortero(env: Record<string, string | undefined>, portero: Readonly<Record<string, string>> | null): string[] {
  if (env.VERCEL_ENV !== "production" || env.VITE_ALTA !== "1" || !banderasDeVenta(env).pago || !ventaAbiertaATodos(env)) return [];
  const donde = "[env.mainnet.vars] de workers/patrocinio/wrangler.toml";
  if (portero === null) return [`La venta abierta pide comparar con el portero en ${donde}, y el archivo no se pudo leer.`];
  const problemas: string[] = [];
  if (!soloLaVentaPorUnidad(portero.PRECIOS)) {
    problemas.push(
      `La venta abierta pide PRECIOS con el producto por unidad solo (sorteo:<monto>:1:<días>, sin alta ni p10) en ${donde}: el portero tiene que vender por unidad antes de que el sitio lo prometa.`,
    );
  }
  if (portero.ALTAS_PAGO !== "1") {
    problemas.push(`La venta abierta pide ALTAS_PAGO = "1" en ${donde}: el portero tiene que cobrar antes de que el sitio venda.`);
  }
  return problemas;
}
