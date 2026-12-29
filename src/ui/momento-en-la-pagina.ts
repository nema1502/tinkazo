import { t } from "../i18n";
import { app } from "../state";
import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import { alCambiarElToqueDeSellar, sorteoSinTerminar } from "./logo-a-tiempo";
import { alCambiarLaMarcha, sorteoEnMarcha } from "./sorteo-en-marcha";
import { EN_EL_MOMENTO, FALTA_UNA_PARTE } from "./tapa-la-sala";
import { alCambiarLaEsperaDelToque, esperaALaRed, hayToqueQueEspera } from "./toque-que-espera";

/**
 * La página sabe que hay un sorteo en marcha, también con la espera adentro de la página y sin nada en grande encima: lo que se ofrece
 * solo (el aviso de versión nueva) espera a que termine (docs/ux.md, principio 9). Quien cambia cuántos premios se vieron, o deja el
 * resultado en duda, la llama: esas dos cosas no mueven nada que se pueda mirar desde afuera (`draw.ts`).
 */
export function marcarElMomento(): void {
  // Con varios premios, hasta que salió el último: entre uno y otro la sala sigue mirando el mismo sorteo.
  const d = app.drawn, faltan = d?.revelados !== undefined && d.revelados < d.winners.length && d.noCoincide !== true;
  document.body.toggleAttribute(EN_EL_MOMENTO, sorteoSinTerminar() || faltan || sorteoEnMarcha() || hayToqueQueEspera() || esperaALaRed());
  // Pedía recargar antes de sortear, y ya se sorteó: con quien ganó a la vista no vuelve a salir. Lo que falte para guardarlo lo dice `draw.ts`.
  if (d) document.querySelector(`.${FALTA_UNA_PARTE}`)?.remove();
}

export function iniciarElMomento(): void {
  for (const oir of [alCambiarElToqueDeSellar, alCambiarLaMarcha, alCambiarLaEsperaDelToque]) oir(marcarElMomento);
  // Una lista sellada que se retoma, o que se suelta, no pasa por ningún toque: la página cambia de paso.
  const ojo = new MutationObserver(marcarElMomento);
  for (const id of ["sec-frozen", "winner-box"]) {
    const el = document.getElementById(id);
    if (el) ojo.observe(el, { attributes: true, attributeFilter: ["style"], childList: true });
  }
  marcarElMomento();
}

/** Lo que se suma a un aviso que lleva a recargar: que la lista se conserva, solo si hay una. */
export const tuListaSigue = (): string => (document.getElementById("names")?.childElementCount ? ` ${t("listaSeConserva")}` : "");

/** Cada cuánto se mira si volvió: un wifi sin internet no avisa cuando vuelve. */
export const CADA_CUANTO_SE_MIRA_MS = 3_000;

/** Mira si volvió internet mientras ese aviso esté a la vista, y ahí lo dice una vez: `alVolver` cambia lo que ya no es verdad. */
export function cuandoVuelvaInternet(aviso: HTMLElement, alVolver: () => void): void {
  let mirando = false;
  const mirar = async (): Promise<void> => {
    if (!aviso.isConnected) return soltar();
    if (mirando) return;
    mirando = true;
    const como = await comoEstaInternet();
    mirando = false;
    if (sinSalida(como)) return;
    soltar();
    if (aviso.isConnected) alVolver();
  };
  const mirarYa = (): void => void mirar();
  const reloj = setInterval(mirarYa, CADA_CUANTO_SE_MIRA_MS);
  addEventListener("online", mirarYa);
  const soltar = (): void => {
    clearInterval(reloj);
    removeEventListener("online", mirarYa);
  };
}
