import { type EventoDeHoy, type QueHace, abiertoAhora, cuantosEntran, estrenaLaCampana, llenaElDeHoy, loDeEstaTanda, loQueGastaSolo, puedeSellar } from "../evento-cuenta";
import { cuandoVuelve } from "../evento-cuando";
import { type LineaDelEvento, lineaDelEvento } from "../evento-textos";
import type { Lang } from "../idioma";
import { eventoLeido, loQueLeQueda, sellaConOtraCuenta } from "../ingreso/tecla";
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
  /** Al evento de hoy le quedan minutos, y este sorteo sale solo si entra en él. */
  porCerrar?: true;
  /** El evento de hoy, si hay uno abierto: hasta cuándo, cuántas tandas lleva y cuántas más entran. */
  abierto: EventoDeHoy["abierto"];
  /** Con sus premios, este sorteo llena el evento de hoy: no entra ninguno más. */
  completa?: true;
  /** El tope de sorteos de la persona y, si está lleno, cuándo vuelve. */
  tope: EventoDeHoy["tope"] | null;
  /** Cuántos caben hoy en el servicio, si son menos que los de un evento, o null si no se sabe cuántos. */
  caben?: number | null;
  /**
   * Lo que entra en un evento que se abre ahora, según cómo sella esta persona. Sin él no se promete cuántos: la tecla lleva a sellar con
   * otra cuenta, y de esa todavía no se sabe. `deCampana`: este sorteo estrena lo que trae la inscripción paga de una campaña.
   */
  nuevo?: { tandas: number; horas: number; deCampana?: true };
}

type Cuenta = { label: string; address: string } | null;

const armar = (evento: EventoDeHoy | null, quedan: number, premios: number, ahora: number): LoDeHoy => {
  const hace = loDeEstaTanda(evento, quedan, premios, ahora);
  return { quedan, porEvento: evento?.prendida === true, ...hace, ...(llenaElDeHoy(evento, premios, ahora) ? { completa: true as const } : {}), abierto: hace.porCerrar ? abiertoAhora(evento, ahora, 0) : abiertoAhora(evento, ahora), tope: evento?.tope ?? null, ...(evento?.caben === undefined ? {} : { caben: evento.caben }), ...(evento ? { nuevo: { tandas: evento.tandas, horas: evento.horas, ...(estrenaLaCampana(evento, premios, hace) ? { deCampana: true as const } : {}) } } : {}) };
};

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
    if (quedan === null) return null;
    const l = armar(eventoLeido(cuenta.address), quedan, premios, ahora);
    if (sellaConOtraCuenta()) delete l.nuevo;
    return l;
  }
  return cobroPorUso() ? loDelEstado(ultimoEstado(cuenta.address), premios, ahora) : null;
}

/** Si después de este no puede sellar otro por ahora, por su tope o porque no cabe. Con un tope que puede crecer al sellar, no se sabe. */
const esElUltimoPorAhora = (l: LoDeHoy): boolean => (l.tope?.quedan === 1 && !l.tope.crece) || l.caben === 1;

/** Lo que se dice junto a Siguiente premio: si el que sigue entra en el evento de hoy o abre otro. null si no hay qué decir. */
export function lineaDelSiguiente(l: LoDeHoy | null, idioma: Lang): string | null {
  // Con minutos por delante no se promete nada del que sigue: lo dice la línea de la tecla cuando se arma.
  if (!l || (!l.porEvento && l.que !== "entra") || !puedeSellar(l.que) || l.porCerrar) return null;
  if (l.que !== "gasta") {
    const ultimo = esElUltimoPorAhora(l) ? "esElUltimoDelTope" : l.abierto?.quedan === 1 || l.completa ? "esElUltimo" : null;
    return `${lineaDelEvento("siguiente", idioma)}${ultimo ? ` ${lineaDelEvento(ultimo, idioma)}.` : ""}`;
  }
  return l.quedan === 1 ? lineaDelEvento("siguienteAbreElUltimo", idioma) : lineaDelEvento("siguienteAbre", idioma, { n: l.quedan });
}

/**
 * Cuántos sorteos entran, dicho antes del toque: al abrir un evento, hasta cuántos y en cuántas horas, o que este ya lo llena, y en el de
 * hoy, si es el último que entra o si sus premios lo llenan. Nunca más de los que deja el tope de la persona ni de los que caben hoy en el servicio, y
 * si no se sabe cuántos son, no se dice. Si estrena lo de una campaña, también lo dice, con dónde ensayar. Así nadie se entera después del segundo premio de que el tercero abre otro.
 */
function loQueCabe(l: LoDeHoy, premios: number, idioma: Lang): string | undefined {
  if (l.porCerrar || (l.que !== "entra" && l.que !== "gasta")) return undefined;
  const campana = l.nuevo?.deCampana ? lineaDelEvento("deCampana", idioma, { tandas: l.nuevo.tandas }) : null;
  if (l.que === "gasta" && l.usa >= loQueGastaSolo(premios)) {
    if (!l.nuevo) return undefined;
    // Con el tope en cero y este sorteo que igual sale, el tope ya volvió: no se sabe cuántos deja.
    const delTope = l.tope && l.tope.quedan > 0 ? l.tope.quedan : Infinity;
    const cabrian = Math.min(cuantosEntran(l.nuevo.tandas, premios), l.caben ?? Infinity);
    // Con sus premios se llena o entra uno solo: eso se sabe siempre.
    if (cabrian > 1 && (l.caben === null || (l.tope?.crece && delTope < cabrian))) return campana ?? undefined;
    const deja = Math.min(delTope, l.caben ?? Infinity);
    const tandas = Math.min(cabrian, deja);
    const entran = esElUltimoPorAhora(l) ? lineaDelEvento("esElUltimoDelTope", idioma) : tandas > 1 ? lineaDelEvento("entranHasta", idioma, { tandas, horas: l.nuevo.horas }) : lineaDelEvento("seLlena", idioma);
    return campana ? `${campana}. ${entran}` : entran;
  }
  // El que agranda el de hoy con lo de una campaña le suma sus lugares: es el último solo si ya los llena.
  const ultimo = campana && l.nuevo && l.abierto ? l.abierto.lleva + 1 >= l.nuevo.tandas : l.abierto?.quedan === 1;
  const cierra = esElUltimoPorAhora(l) ? "esElUltimoDelTope" : ultimo ? "esElUltimo" : l.completa ? "seLlena" : null;
  const partes = [campana, cierra && lineaDelEvento(cierra, idioma)].filter((x) => x !== null);
  return partes.length ? partes.join(". ") : undefined;
}

/**
 * Lo que se dice junto a la tecla antes del toque: la línea entera, la corta, que es la que se ve, y cuántos sorteos entran, que va
 * detrás de las dos. null si no hay nada del evento que decir.
 */
export function lineaDeHoy(l: LoDeHoy | null, premios: number, idioma: Lang, ahora: number = Date.now()): { entera: string; corta: string; caben?: string } | null {
  const dicho = loQueGasta(l, premios, idioma, ahora);
  const caben = l && dicho ? loQueCabe(l, premios, idioma) : undefined;
  return dicho && caben ? { ...dicho, caben } : dicho;
}

function loQueGasta(l: LoDeHoy | null, premios: number, idioma: Lang, ahora: number): { entera: string; corta: string } | null {
  if (!l || (!l.porEvento && l.que !== "entra")) return null;
  const n = l.quedan;
  const decir = (entera: LineaDelEvento, corta: LineaDelEvento, datos: Record<string, string | number> = { n }) => ({ entera: lineaDelEvento(entera, idioma, datos), corta: lineaDelEvento(corta, idioma, { n: n - l.usa, ...datos }) });
  if (l.que === "tope" && l.tope) {
    const cuando = cuandoVuelve(l.tope.vuelve ?? ahora + 86_400_000, idioma, ahora);
    return decir("tope", "cortaTope", { max: l.tope.max, cuando });
  }
  if (l.que === "sin-lugar") return decir("sinLugar", "cortaSinLugar");
  // Entra solo si se sella ya. Si además gasta (pasó de 50 premios), es el último: con dos alcanzaba para abrir otro.
  if (l.porCerrar) return l.que === "gasta" ? decir("porCerrarElUltimo", "cortaElUltimo") : decir("porCerrar", "cortaPorCerrar");
  if (l.que === "entra") return decir("entra", "cortaEntra");
  if (l.que === "cortesia") return decir("cortesia", "cortaCortesia");
  // Queda uno y este sorteo pide dos: por qué no alcanza, antes del toque.
  if (l.que === "no-alcanza") return n > 0 ? decir("noAlcanzaDos", "cortaNoAlcanzaDos") : decir("noAlcanza", "cortaNoAlcanza");
  // Más de 50 premios y gasta menos que un evento nuevo: es el de hoy, que pasa a contar uno más.
  if (l.usa < loQueGastaSolo(premios)) return decir(n === 1 ? "agrandaElUltimo" : "agranda", "cortaAgranda");
  const abreOtro = l.abierto !== null;
  if (l.usa === 2) {
    const entera = lineaDelEvento(abreOtro ? "abreDos" : "usaDos", idioma, { n });
    return { entera, corta: lineaDelEvento("cortaUsa", idioma, { usa: 2, n }) };
  }
  if (n === 1) return decir(abreOtro ? "abreElUltimo" : "usaElUltimo", "cortaElUltimo");
  if (!abreOtro) return { entera: lineaDelEvento("usaUno", idioma, { n }), corta: lineaDelEvento("cortaUsa", idioma, { usa: 1, n }) };
  return { entera: lineaDelEvento("abreOtro", idioma, { n }), corta: lineaDelEvento(n === 2 ? "cortaAbreElUltimo" : "cortaAbre", idioma, { n: n - 1 }) };
}
