/**
 * Ver el video (#748) en las páginas que abre cualquiera desde un enlace: la del evento y la de comprobar. Baja después del veredicto, y
 * la pantalla de compartir, recién con el toque.
 *
 * Lo que cuenta el video y la foto es lo que se comprobó, y no lo que dice el enlace: el premio y la fecha se pueden cambiar a mano.
 */

import { conSalida, conSusEstilos } from "../../carga-con-salida";
import { getLang, onLangChange, textos } from "../../idioma";
import type { Logo } from "../../logo";
import type { SorteoDelEvento } from "../../protocol/evento";
import type { SorteoDeOtraParte } from "../../protocol/noche";
import { premioDe, type Revision } from "../../protocol/verificacion";
import { tv } from "./textos";
import { ponerAlLado, sePuede, type SorteoParaVer } from "./ver";

/** Lo que se comprobó de un sorteo, con su firma. */
type Comprobado = SorteoParaVer & { readonly signature?: string | null | undefined };

/**
 * Pone el botón al final de `donde`, si el aparato puede y todos los sorteos tienen video. Va al final porque llega después que los demás:
 * en el medio los correría abajo del dedo de quien ya iba a tocar uno.
 */
async function poner(compartir: HTMLElement, donde: HTMLElement | null, sorteos: readonly Comprobado[], abrir: (b: HTMLButtonElement) => void): Promise<void> {
  const fila = compartir.parentElement;
  if (!fila || !donde || !compartir.id || sorteos.some((s) => !s.signature) || !(await sePuede())) return;
  ponerAlLado(fila, `#${compartir.id}`, () => sorteos);
  const b = fila.querySelector<HTMLButtonElement>("[data-ver-video]");
  if (!b) return;
  donde.append(b);
  b.addEventListener("click", () => abrir(b));
  onLangChange(() => (b.textContent = tv(b.getAttribute("aria-busy") ? "preparando" : "verVideo")));
}

/** Un sorteo del evento con el premio y la fecha de su sello, si se leyó. Lo demás ya se comparó con la cadena. */
export function comoSeSello(s: SorteoDelEvento, r: Revision): SorteoDelEvento {
  const { prize, sealedAt, ...resto } = s, historial = r.fuente === "historial" && r.historial?.ok ? r.historial.sello : null;
  const premio = premioDe(r, prize, (["es", "en"] as const).map((l) => String(textos(l)["defaultMeta"])));
  const cuando = r.registro?.sello?.sealedAt ?? historial?.closedAt ?? (r.ancla.tipo === "libre" ? sealedAt : undefined);
  return { ...resto, ...(r.firma ? { signature: r.firma } : {}), ...(premio ? { prize: premio } : {}), ...(cuando ? { sealedAt: cuando } : {}) };
}

/** Lo más que puede correrse la fecha del enlace de la de su sello: son dos relojes. */
const MISMA_HORA = 600;
/** Si el enlace dice lo mismo que se comprobó: entonces se manda ese, que es el que ya tiene la gente. */
const diceLoMismo = (a: SorteoDelEvento, b: SorteoDelEvento): boolean => (a.prize ?? "").trim() === (b.prize ?? "").trim() && Math.abs((a.sealedAt ?? b.sealedAt ?? 0) - (b.sealedAt ?? 0)) <= MISMA_HORA;

/** Lo que trajo el enlace del evento además de sus sorteos. */
export interface DelEnlace {
  /** El de quien organiza. La página lo muestra con todo comprobado, que es cuando aparece este botón. */
  readonly logo: Logo | null;
  readonly otras?: readonly SorteoDeOtraParte[] | undefined;
}

/** Baja la pantalla de compartir y la abre. Mientras tanto el botón lo dice, y si no bajó también: el toque nunca queda sin respuesta. */
async function abrirCon(b: HTMLButtonElement, abrir: (m: typeof import("../compartir")) => void): Promise<void> {
  if (b.getAttribute("aria-busy")) return;
  let dice = b.nextElementSibling;
  if (!dice?.matches(".vd-no")) {
    b.after((dice = Object.assign(document.createElement("p"), { className: "vd-no" })));
    dice.setAttribute("role", "status");
  }
  const renglon = dice, soltar = (falta: string): void => {
    b.removeAttribute("aria-busy");
    b.textContent = tv("verVideo");
    renglon.textContent = falta;
  };
  renglon.textContent = "";
  b.setAttribute("aria-busy", "true");
  b.textContent = tv("preparando");
  await conSalida(conSusEstilos(import("../compartir")), (m) => {
    soltar("");
    abrir(m);
  }, () => soltar(tv("noAbrio")));
}

/** En la del evento va adentro del veredicto, que es lo primero que se ve: la barra de abajo está fija, y crecer le cambiaría el lugar a Compartir. */
export function ofrecerEnElEvento(compartir: HTMLElement, veredicto: HTMLElement, vistos: readonly { s: SorteoDelEvento; r: Revision }[], titulo: () => string, { logo, otras }: DelEnlace = { logo: null }): Promise<void> {
  const sorteos = vistos.map(({ s, r }) => comoSeSello(s, r));
  // El mismo enlace que manda Compartir, con su logo y lo que dice de las otras partes, y sin guardar otra copia. Con el premio o la
  // fecha cambiados a mano no: se arma uno con lo del sello.
  const enlace = vistos.every(({ s }, i) => diceLoMismo(s, sorteos[i] as SorteoDelEvento)) ? `${location.origin}/evento.html${location.hash}` : undefined;
  return poner(compartir, veredicto, sorteos, (b) => void abrirCon(b, (m) => void m.compartirEvento(titulo(), sorteos, getLang(), logo, "video", { enlace, otras, sinNombre: true })));
}

/** En la de comprobar, `abrir` es lo mismo que hace Compartir, directo en el video: la página ya sabe qué se comprobó. */
export const ofrecerEnElComprobante = (compartir: HTMLElement, visto: Comprobado, abrir: () => void): Promise<void> => poner(compartir, compartir.parentElement, [visto], abrir);
