import { t } from "../i18n";
import { app } from "../state";
import { comoEstaInternet } from "../stellar/como-esta-internet";
import { alCambiarElToqueDeSellar, sorteoSinTerminar } from "./logo-a-tiempo";
import { alCambiarLaMarcha, sorteoEnMarcha } from "./sorteo-en-marcha";
import { EN_EL_MOMENTO } from "./tapa-la-sala";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "./toque-que-espera";

/**
 * La página sabe que hay un sorteo en marcha, también con la espera adentro de la página y sin nada en grande encima: lo que se ofrece
 * solo (el aviso de versión nueva) espera a que termine (docs/ux.md, principio 9).
 */
function marcar(): void {
  // Con varios premios, hasta que salió el último: entre uno y otro la sala sigue mirando el mismo sorteo.
  const d = app.drawn, faltan = d?.revelados !== undefined && d.revelados < d.winners.length && d.noCoincide !== true;
  document.body.toggleAttribute(EN_EL_MOMENTO, sorteoSinTerminar() || faltan || sorteoEnMarcha() || hayToqueQueEspera());
}

export function iniciarElMomento(): void {
  for (const oir of [alCambiarElToqueDeSellar, alCambiarLaMarcha, alCambiarLaEsperaDelToque]) oir(marcar);
  // Una lista sellada que se retoma, o que se suelta, no pasa por ningún toque: la página cambia de paso.
  const ojo = new MutationObserver(marcar);
  for (const id of ["sec-frozen", "winner-box"]) {
    const el = document.getElementById(id);
    if (el) ojo.observe(el, { attributes: true, attributeFilter: ["style"], childList: true });
  }
  marcar();
}

/** Lo que se suma a un aviso que lleva a recargar: que la lista se conserva, solo si hay una. */
export const tuListaSigue = (): string => (document.getElementById("names")?.childElementCount ? ` ${t("listaSeConserva")}` : "");

/** Cada cuánto se mira si volvió: un wifi sin internet no avisa cuando vuelve. */
export const CADA_CUANTO_SE_MIRA_MS = 3_000;

/** Un aviso de que no hay internet se va apenas vuelve. */
export function seVaCuandoVuelve(aviso: HTMLElement): void {
  let mirando = false;
  const mirar = async (): Promise<void> => {
    if (!aviso.isConnected) return soltar();
    if (mirando) return;
    mirando = true;
    const como = await comoEstaInternet();
    mirando = false;
    if (como === "sin") return;
    aviso.remove();
    soltar();
  };
  const alVolver = (): void => void mirar();
  const reloj = setInterval(alVolver, CADA_CUANTO_SE_MIRA_MS);
  addEventListener("online", alVolver);
  const soltar = (): void => {
    clearInterval(reloj);
    removeEventListener("online", alVolver);
  };
}
