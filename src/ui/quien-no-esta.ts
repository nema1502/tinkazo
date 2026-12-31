import { paraMostrar } from "../equipos/etiquetas";
import { t } from "../i18n";
import { modesVisible } from "../modos/bandera";
import { nombreDePersona, sinLasPersonasQueSalieron } from "../participaciones";
import { app, type Drawn, type Frozen } from "../state";
import { premioDeLugarEn } from "./lugares-de-meta";
import { lugaresVistos } from "./orden-de-premios";
import { di } from "./quien-no-esta-textos";

/**
 * Quien ganó y no está, marcado en el momento (#744).
 *
 * Los premios de un sorteo comparten un sello: mientras falta mostrar alguno, sortear de nuevo el de quien no está soltaría a los que
 * todavía no salieron. Por eso marcar no frena nada ni sortea nada. Queda anotado al lado de su nombre, los premios siguen saliendo, y al
 * final se sortean de nuevo, juntos, los de todas las personas marcadas (`newDraw` en `draw.ts`), entre quienes no ganaron. Si la persona
 * aparece antes, otro toque la vuelve a poner.
 *
 * Con un solo premio no hay nada que esperar: ahí No está pregunta y sortea de nuevo en el mismo toque, como siempre.
 *
 * La marca va con el resultado (`Drawn.ausentes`): por eso sigue al cerrar la pantalla grande y al recargar. No cambia el sello, ni a
 * quién le tocó, ni el comprobante.
 */

/** Sus textos, para quien ya usa esto. */
export { di } from "./quien-no-esta-textos";

/** Se marcó a alguien, o apareció. El detalle es su resultado (`Drawn`). */
export const CAMBIO_QUIEN_NO_ESTA = "tinkazo:quien-no-esta";

/** Con varios premios, No está se marca. Con uno solo se sortea de nuevo ahí mismo. */
export const seMarca = (): boolean => (app.drawn?.winners.length ?? 0) > 1;

/** Quién ganó el lugar `k`, por persona: quien juega varias veces se marca una vez, con todo lo que ganó. */
function deQuien(k: number): string {
  const linea = app.frozen?.names[app.drawn?.winners[k] ?? -1] ?? "";
  return modesVisible() ? nombreDePersona(linea) : linea;
}

/** Los lugares que la sala ya vio. */
const vistos = (): number[] => (app.frozen && app.drawn ? lugaresVistos(app.drawn.winners.length, app.drawn.revelados, app.frozen.prize) : []);

let tienePago: (k: number) => boolean = () => false;
/**
 * Quién sabe si el premio del lugar `k` ya se pagó, o se está pagando (`pagos-resultado.ts`). Ese premio no se sortea de nuevo aunque lo
 * marquen: el reemplazo tiene otro número, y se pagaría dos veces.
 */
export const mirarLosPagos = (dice: typeof tienePago): void => void (tienePago = dice);
/** Lo que se sabe ahora, o lo que ya se sabía de este resultado (`Drawn.pagos`): el panel tarda en llegar y en leer la red. */
const yaCobro = (k: number): boolean => tienePago(k) || app.drawn?.pagos?.[k] !== undefined;

/** Los lugares ya vistos de quienes no están, de menor a mayor: los premios que hay que volver a sortear. */
export function lugaresPorSortear(): number[] {
  const quienes = new Set((app.drawn?.ausentes ?? []).map(deQuien));
  return quienes.size ? vistos().filter((k) => quienes.has(deQuien(k)) && !yaCobro(k)) : [];
}
export const noEsta = (k: number): boolean => lugaresPorSortear().includes(k);
/** Los lugares ya vistos que conservan quienes no están, porque ese premio ya se les pagó. */
export function lugaresQueConservan(): number[] {
  const quienes = new Set(lugaresPorSortear().map(deQuien));
  return quienes.size ? vistos().filter((k) => quienes.has(deQuien(k)) && yaCobro(k)) : [];
}

/** Cuántos premios habría que volver a sortear si tampoco está quien ganó el lugar `k`: los suyos y los de quienes ya se marcaron, también los que faltan salir. */
function premiosConEse(k: number): number {
  const ganaron = app.drawn?.winners ?? [], quienes = new Set([...(app.drawn?.ausentes ?? []), k].map(deQuien));
  return ganaron.filter((_, x) => quienes.has(deQuien(x)) && !yaCobro(x)).length;
}
/**
 * Queda con quién volver a sortear también todo lo de esa persona: si no, algún premio se quedaría sin nadie. A quien ya está marcado se lo
 * puede volver a poner siempre.
 */
export const sePuedeMarcar = (k: number): boolean => noEsta(k) || (!yaCobro(k) && premiosConEse(k) <= quedanLibres());
const quedanLibres = (): number => sinLasPersonasQueSalieron(app.frozen?.names ?? [], app.drawn?.winners ?? [], modesVisible()).length;
/** Había con quién reemplazar, y para quien ganó el lugar `k` ya no alcanza. */
const noAlcanza = (k: number): boolean => quedanLibres() > 0 && !yaCobro(k) && !sePuedeMarcar(k);

/** Marca a quien ganó el lugar `k`, o lo vuelve a poner si ya apareció. */
export function marcarQuienNoEsta(k: number, falta = !noEsta(k)): void {
  const { drawn } = app;
  if (!drawn || falta === noEsta(k) || (falta && !sePuedeMarcar(k))) return;
  const otros = (drawn.ausentes ?? []).filter((x) => deQuien(x) !== deQuien(k));
  drawn.ausentes = falta ? [...otros, k] : otros;
  document.dispatchEvent(new CustomEvent(CAMBIO_QUIEN_NO_ESTA, { detail: drawn }));
}

/** Apareció esa persona, por su nombre en la pantalla. */
export function aparecio(quien: string): void {
  const suyo = lugaresPorSortear().find((k) => quienGano(k) === quien);
  if (suyo !== undefined) marcarQuienNoEsta(suyo, false);
}

/** El nombre de quien ganó el lugar `k`, como lo dice la pantalla. */
function quienGano(k: number): string {
  const { frozen, drawn } = app, dicho = frozen ? (paraMostrar(frozen.names)[drawn?.winners[k] ?? -1] ?? "") : "";
  return modesVisible() ? nombreDePersona(dicho) : dicho;
}

/** Los nombres de quienes no están, como los dice la pantalla. */
export const quienesNoEstan = (): string[] => [...new Set(lugaresPorSortear().map(quienGano))];

/** Qué premios se sortean de nuevo: los iguales una vez, con cuántos son. Vacío si no tienen nombre. */
export function premiosDe(prize: string, lugares: readonly number[]): string {
  const son = new Map<string, number>();
  for (const k of lugares) {
    const premio = (premioDeLugarEn(prize, k + 1) ?? prize).trim();
    if (premio) son.set(premio, (son.get(premio) ?? 0) + 1);
  }
  return [...son].map(([premio, n]) => (n > 1 ? `${premio} x${n}` : premio)).join(", ");
}

/** Lo que dice el toque que marca, y el que vuelve a poner a la persona. */
export const diceElToque = (k: number): string => (noEsta(k) ? di("volvio") : t("ausenteBtnCorto"));

/** El de todos juntos, que abre la lista: con alguien marcado, desde ahí también se lo vuelve a poner. */
export const diceElDeTodos = (): string => (lugaresPorSortear().length ? di("noEstaOVolvio") : t("ausenteBtnCorto"));

const faltaMostrar = (): boolean => vistos().length < (app.drawn?.winners.length ?? 0);

/** La línea que dice qué premios se sortean de nuevo, y cuándo. Con `k`, solo lo de esa persona. Sin `k` dice también si ya no se puede marcar a nadie más. Vacía si no falta nadie. */
export function lineaDeLoQueFalta(k?: number): string {
  const lugares = lugaresPorSortear().filter((x) => k === undefined || deQuien(x) === deQuien(k));
  if (!lugares.length) return "";
  const premios = premiosDe(app.frozen?.prize ?? "", lugares), dice = di(faltaMostrar() ? "alFinal" : "falta");
  return `${dice}${premios ? `: ${premios}` : ""}${k === undefined && vistos().some(noAlcanza) ? `. ${di("nadieMas")}` : ""}`;
}

/**
 * Lo mismo para la mesa, en un renglón: ahí cada nombre lleva su cartelito, y una línea más alta empuja lo de arriba sobre quienes ganaron.
 * Con todo mostrado no dice nada: lo dice el botón que sortea de nuevo.
 */
export function avisoDeLaMesa(): string {
  const lugares = lugaresPorSortear();
  if (!lugares.length || !faltaMostrar()) return "";
  if (lugares.length > 1) return di("alFinalVarios", { n: lugares.length });
  const premio = premiosDe(app.frozen?.prize ?? "", lugares);
  return premio && premio.length <= ENTRA_EN_LA_MESA ? `${di("alFinal")}: ${premio}` : di("alFinal");
}
/** Y mientras se arma el reemplazo de `n` personas. Con varias suele haber más premios en la mesa: va en un renglón también en un celular angosto. */
export const avisoDelReemplazo = (n: number): string => di(n > 1 ? "enLaMesaVarios" : "enLaMesa");

/** Lo que se lee al lado de quien ganó el lugar `k`: que no está, y que su premio se sortea de nuevo. Vacío si está. */
export const dichoDe = (k: number): string => (noEsta(k) ? `${t("ausenteBtnCorto")}. ${lineaDeLoQueFalta(k)}` : "");

/** En la ventana de quien ganó el lugar `k`: lo mismo o, si no se la puede marcar, por qué. */
export const loDe = (k: number): string => dichoDe(k) || (yaCobro(k) ? di("yaPagado") : noAlcanza(k) ? di("nadieMas") : "");

/** Cómo está quien ganó el lugar `k`, para la lista de ¿Quién no está?: que no está y, aparte, qué hace el toque. Nada si está. */
export function comoEsta(k: number): HTMLElement[] {
  if (!noEsta(k)) return [];
  return [["sg-falto", t("ausenteBtnCorto")], ["", di("siVolvio")]].map(([clase = "", dice = ""]) => {
    const s = document.createElement("small");
    s.className = clase;
    s.textContent = dice;
    return s;
  });
}

/** Hasta dónde un premio se dice en el botón, y en el renglón de la mesa. Uno más largo lo dice la línea, o el cartelito al lado de su nombre. */
const ENTRA_EN_EL_BOTON = 16, ENTRA_EN_LA_MESA = 8;
/** El botón principal, con todos los premios mostrados y alguien que no está. Vacío si va el de siempre. */
export function botonDeSortearDeNuevo(): string {
  const lugares = faltaMostrar() ? [] : lugaresPorSortear(), premio = premiosDe(app.frozen?.prize ?? "", lugares);
  if (!lugares.length) return "";
  if (lugares.length > 1) return di("otras", { n: lugares.length });
  return premio && premio.length <= ENTRA_EN_EL_BOTON ? `${di("otra")}: ${premio}` : di("otra");
}

/** «Ana, Beto y Caro». */
const juntos = (nombres: readonly string[]): string => (nombres.length < 2 ? (nombres[0] ?? "") : di("varios", { a: nombres.slice(0, -1).join(", "), b: nombres[nombres.length - 1] as string }));
/** La nota de arriba de la lista cuando faltan varias personas. Con una sola, la de siempre (`ausenteNota`). */
export const notaDeVarios = (nombres: readonly string[], premios: number, quedan: number, equipos: boolean | undefined): string =>
  di("nota", { n: premios, quedan: di(equipos ? "equipos" : "personas", { n: quedan }), quienes: juntos(nombres) });

export interface Reemplazo {
  /** Cómo se llaman quienes no estaban. */
  readonly quienes: readonly string[];
  /** Los lugares de los premios que se sortean de nuevo, si se saben: lo que ya se le pagó a esa persona sigue siendo suyo. */
  readonly lugares: readonly number[] | undefined;
  /** El sorteo en el que ganaron. */
  readonly sello: Frozen;
  /** Las líneas entre las que se sortea de nuevo lo suyo. */
  readonly quedaron: readonly string[];
}
let reemplazo: Reemplazo | null = null;
/** Se deja el sorteo de ahora porque `quienes` no estaban, o empieza otro que no reemplaza a nadie (vacío). */
export function seVaAReemplazar(quienes: readonly string[], { frozen, drawn, lugares }: { frozen: Frozen | null; drawn: Drawn | null; lugares?: readonly number[] | undefined } = app): void {
  reemplazo = quienes.length && frozen && drawn ? { quienes: [...new Set(quienes)], lugares, sello: frozen, quedaron: sinLasPersonasQueSalieron(frozen.names, drawn.winners, modesVisible()) } : null;
}
/**
 * A quiénes se reemplaza con esta lista, la que se está armando o la sellada. Vale mientras siga siendo la de ese reemplazo, con más de la
 * mitad de quienes quedaron: con otra gente ya es otro sorteo, sin importar cómo se cambió. Lo leen la mesa y los celulares que miran.
 */
export function aQuienesSeReemplaza(lista: readonly string[]): Reemplazo | null {
  if (!reemplazo) return null;
  const hay = new Set(lista), siguen = reemplazo.quedaron.filter((n) => hay.has(n)).length;
  return siguen * 2 > reemplazo.quedaron.length ? reemplazo : null;
}
