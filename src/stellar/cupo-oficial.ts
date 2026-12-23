import { sorteosDelSello } from "./acceso-oficial";
import { conCuandoVuelve } from "../evento-cuando";
import type { EstadoDelPatrocinio } from "./patrocinador";

/**
 * Lo que se le dice a la persona de sus sorteos oficiales (diseño del cobro por uso, sección 6.4): cuántos le quedan, el
 * próximo vencimiento con cuántos vencen, cuánto gasta cada premio y qué le queda junto a «Siguiente premio». Son
 * funciones puras sobre lo que dijo el portero (`estado.oficial`, de `/cupo`) y los textos de `alta-textos.ts`: no tocan
 * la página (`ui/cupo-patrocinio.ts` las pinta).
 *
 * Solo hay algo que decir si la cuenta tiene acceso y el portero dijo cuántos sorteos le quedan. Sin eso, `null`.
 */

type Decir = (clave: string) => string;

/** Hasta cuántos sorteos se avisa «Sumá más antes de tu próximo evento», y solo si hay con qué sumar (el botón al lado). */
export const POCOS_SORTEOS = 2;

/** Hasta cuántos ganadores un sello gasta un sorteo oficial; con más, dos (lo mismo que el portero y `acceso-oficial.ts`). */
export const GANADORES_DE_UN_SORTEO = 50;

/** El día en que vence algo, dicho en hora de Bolivia: «14 de enero» o «January 14». */
export function fechaDeVencimiento(ms: number, idioma: string): string {
  try {
    return new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long", timeZone: "America/La_Paz" }).format(new Date(ms));
  } catch {
    return "";
  }
}

interface Sorteos {
  quedan: number;
  proximoVence: { fecha: number; cuantos: number } | null;
}

/** Los sorteos oficiales de la cuenta, si se sabe cuántos son. */
function sorteosDe(estado: EstadoDelPatrocinio | null): Sorteos | null {
  if (!estado || estado.rige === "cerrado") return null;
  const oficial = estado.oficial;
  if (!oficial || !oficial.acceso || !oficial.sorteos) return null;
  return oficial.sorteos;
}

const poner = (texto: string, datos: Record<string, string | number>): string => Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), texto);

/** «Te quedan 13 sorteos oficiales.» (o «Te queda 1 sorteo oficial.»), con la clave que corresponde a n. */
function cuantosQuedan(n: number, decir: Decir, pocos: boolean): string {
  if (n === 1) return decir("cupoOfQueda1");
  return poner(decir(pocos ? "cupoOfPocos" : "cupoOfQuedan"), { n });
}

/**
 * La línea del cupo, junto a «Sellar la lista»: «Te quedan 13 sorteos oficiales. 3 vencen el 14 de enero.» Con cero, que
 * se acabaron y qué hacer; con sorteos de sobra pero el tope de sellos del mes alcanzado, cuándo se libera.
 *
 * `pago`: al lado de la línea va el botón de sumar sorteos (`ui/cupo-patrocinio.ts`). Solo entonces la línea ofrece sumar
 * («Sumá más antes de tu próximo evento», «Usá un cupón o sumá sorteos»): un texto que ofrece comprar va con su botón.
 */
export function lineaDelCupoOficial(estado: EstadoDelPatrocinio | null, idioma: string, decir: Decir, o: { pago?: boolean } = {}): string | null {
  const s = sorteosDe(estado);
  if (!s) return null;
  if (s.quedan <= 0) return decir(o.pago === true ? "cupoOfCeroSumar" : "errAnchor.porteroSinSorteos");
  if (estado?.rige === "portero" && estado.cupo.sellos.quedan <= 0) {
    // Sin el tope no hay número que decir: ante la duda, ninguna línea (la caja de la red ya explica el caso).
    if (estado.cupo.sellos.max <= 0) return null;
    return poner(conCuandoVuelve(decir("cupoOfTopeMes"), estado.cupo.liberaEn, idioma === "en" ? "en" : "es", decir("errAnchor.cupoPronto")), { max: estado.cupo.sellos.max });
  }
  const quedan = cuantosQuedan(s.quedan, decir, o.pago === true && s.quedan <= POCOS_SORTEOS);
  const vence = cuandoVencen(s, idioma, decir);
  return vence === null ? quedan : `${quedan} ${vence}`;
}

/** «3 vencen el 14 de enero.», o `null` si no hay vencimiento que decir. */
function cuandoVencen(s: Sorteos, idioma: string, decir: Decir): string | null {
  const v = s.proximoVence;
  if (!v || !(v.cuantos > 0)) return null;
  const fecha = fechaDeVencimiento(v.fecha, idioma);
  if (!fecha) return null;
  // En singular cuando es uno solo: «Vence el…» con un solo sorteo, y «1 vence el…» si vence uno de varios.
  const todos = v.cuantos >= s.quedan;
  const clave = todos ? (s.quedan === 1 ? "cupoOfVenceSolo" : "cupoOfVencenTodos") : v.cuantos === 1 ? "cupoOfVence1" : "cupoOfVencen";
  return poner(decir(clave), { n: v.cuantos, fecha });
}

/** Con cuántos días de anticipación se avisa que vencen sorteos, aunque queden muchos. */
export const DIAS_DE_AVISO = 7;

/**
 * Si algunos de los sorteos oficiales que quedan vencen dentro de una semana: entonces la línea del cupo se ve aunque queden
 * muchos, para que nadie los pierda sin enterarse.
 */
export function vencenPronto(estado: EstadoDelPatrocinio | null, ahora: number): boolean {
  const s = sorteosDe(estado);
  const v = s?.proximoVence;
  return !!s && s.quedan > 0 && !!v && v.cuantos > 0 && v.fecha - ahora <= DIAS_DE_AVISO * 24 * 60 * 60 * 1000;
}

/** Lo que se ve en la ficha cuando vencen pronto: «3 vencen el 14 de enero», sin el punto. `null` si no hay qué decir. */
export function vencimientoCorto(estado: EstadoDelPatrocinio | null, idioma: string, decir: Decir): string | null {
  const s = sorteosDe(estado);
  const vence = s ? cuandoVencen(s, idioma, decir) : null;
  return vence === null ? null : vence.replace(/\.$/, "");
}

/**
 * La nota chica antes de sellar: cada premio de a uno usa un sorteo y, si son iguales, «Cuántos ganan» los junta en uno;
 * con más de 50 ganadores el sorteo usa dos. Nada si no quedan sorteos (ya lo dice la línea).
 */
export function notaDeUsoOficial(estado: EstadoDelPatrocinio | null, ganadores: number, decir: Decir): string | null {
  const s = sorteosDe(estado);
  if (!s || s.quedan <= 0) return null;
  return ganadores > GANADORES_DE_UN_SORTEO ? decir("cupoOfDoble") : decir("cupoOfUnoPorPremio");
}

/**
 * El aviso antes de sellar cuando los premios que se van a sortear de a uno, cada uno con su sello, piden más sorteos
 * oficiales de los que quedan: «Tu sorteo tiene 5 premios y te quedan 3.» Así la falta se ve antes de empezar, y no en
 * el cuarto premio con la sala mirando.
 *
 * `sellos` dice cuántos ganan en cada sello que se va a hacer: cinco premios de a uno son `[1, 1, 1, 1, 1]`, y cinco
 * iguales con «Cuántos ganan» son `[5]`, un solo sello. Los premios de cada lugar van en el mismo sello que sus
 * ganadores, así que también son uno solo. Nada con un solo sello (si no alcanza, lo dice la compuerta del sello), sin
 * sorteos (ya lo dice la línea del cupo) ni cuando alcanzan.
 */
export function avisoDePremiosDeAUno(estado: EstadoDelPatrocinio | null, sellos: readonly number[], decir: Decir): string | null {
  const s = sorteosDe(estado);
  if (!s || s.quedan <= 0 || sellos.length <= 1) return null;
  const hacenFalta = sellos.reduce((suma, ganadores) => suma + sorteosDelSello(ganadores), 0);
  if (hacenFalta <= s.quedan) return null;
  return poner(decir(s.quedan === 1 ? "pagoFaltanPremios1" : "pagoFaltanPremios"), { p: sellos.length, n: s.quedan });
}

/** Junto a «Siguiente premio (quedan N)»: cuántos sorteos oficiales le quedan para ese premio. */
export function lineaDeSiguientePremio(estado: EstadoDelPatrocinio | null, decir: Decir): string | null {
  const s = sorteosDe(estado);
  if (!s) return null;
  return s.quedan <= 0 ? decir("errAnchor.porteroSinSorteos") : cuantosQuedan(s.quedan, decir, false);
}
