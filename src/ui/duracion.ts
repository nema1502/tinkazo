import { getLang, t } from "../i18n";
import { app, duraPorPremio, paceSeconds, segundosDelShow, sorteoPorArmar, type Game, type Pace } from "../state";
import { enMinutos } from "./en-minutos";
import { juegoDelPremio, premioSellado } from "./juego-por-premio";
import { ordenDeMuestra } from "./orden-de-premios";

const POR_PREMIO = { es: "por premio", en: "per prize" } as const, EN_TOTAL = { es: "en total", en: "in total" } as const;

/** Entre premio y premio la sala festeja: lo que tarda en verse entero quién ganó, antes de tocar Siguiente. */
const FESTEJO_S = 5;

/** Lo que duran los premios de a uno, cada uno en su juego, con el festejo entre uno y otro. Quienes ya ganaron no juegan el que sigue, salvo en la ruleta, que los deja en la rueda. */
export const segundosDeAUno = (p: Pace, juegos: readonly Game[], personas: number | null): number =>
  juegos.reduce((s, g, antes) => s + segundosDelShow(p, g, personas === null || g === "wheel" ? personas : Math.max(2, personas - antes), 1), FESTEJO_S * (juegos.length - 1));

/** Con qué juego sale cada premio y entre cuántas personas: los de la lista sellada o los de la que se está armando. */
function losJuegos(): { juegos: readonly Game[]; personas: number | null } {
  const f = app.frozen, armado = f ? null : sorteoPorArmar();
  if (!f) return { juegos: armado?.juegos ?? [], personas: armado?.personas ?? null };
  const todos = f.names.length, premios = f.numWinners ?? 1;
  // En el orden en que salen, como al armar: el premio mayor va al final, entre quienes quedan.
  return { juegos: ordenDeMuestra(premios, f.prize).map((lugar, van) => juegoDelPremio(premioSellado(f.prize, lugar), { quedan: Math.max(2, todos - van), todos, premios })), personas: todos };
}

/** Los juegos de la lista sellada cuando los premios salen de a uno: puede haber uno distinto en cada premio. Vacío si van todos juntos. */
export const juegosDeLosPremios = (): readonly Game[] => (app.frozen && duraPorPremio() ? losJuegos().juegos : []);

/**
 * Lo que dura con ese ritmo: 41 s, o 41 s por premio si cada uno sale en su juego. Sin aclararlo, quien calcula el tiempo de su evento
 * con el selector se queda corto. Si los juegos son distintos no hay un tiempo por premio, y dice el de todos: 2,5 min en total, el mismo
 * que la tarjeta de la ventana de los premios (`mundo/como-salen-ventana.ts`).
 */
export function duracionDicha(p: Pace): string {
  if (!duraPorPremio()) return `${paceSeconds(p)} s`;
  const { juegos, personas } = losJuegos();
  return new Set(juegos).size > 1 ? `${enMinutos(segundosDeAUno(p, juegos, personas))} ${EN_TOTAL[getLang()]}` : `${paceSeconds(p)} s ${POR_PREMIO[getLang()]}`;
}

/** Una opción del selector de duración: Normal, 41 s. */
export const etiquetaDelRitmo = (p: Pace): string => `${t(p === "rapido" ? "paceFast" : p === "normal" ? "paceNormal" : "paceEpic")}, ${duracionDicha(p)}`;

/** Las opciones del selector de la página. Se rehacen al sellar, al elegir otro juego y al cambiar de idioma: lo que dura sale de todo eso. */
export function pintarRitmos(): void {
  for (const o of document.querySelectorAll<HTMLOptionElement>("#pace option")) {
    const dice = etiquetaDelRitmo(o.value as Pace);
    if (o.textContent !== dice) o.textContent = dice;
  }
}
