import { app } from "../state";
import { newDraw, quedanSinMostrar } from "./draw";
import { ponerLaMismaGente } from "./participants";

/** Lo más que se espera a que la herramienta esté a la vista. */
const TOPE_MS = 3000, CADA_MS = 100;

/** En el celular la gente va en su ventana: se abre, que ahí está Recuperar la lista anterior. En la compu ya está al lado, sin ese botón. */
function abrirTuGente(hace = 0): void {
  const gente = document.getElementById("mundo-cuantas");
  if (gente && gente.getClientRects().length > 0) return gente.click();
  if (hace < TOPE_MS) setTimeout(() => location.hash === "#sortear" && !app.frozen && abrirTuGente(hace + CADA_MS), CADA_MS);
}

/**
 * Repetir con la misma gente (#744): desde Mis sorteos, un sorteo nuevo con quienes jugaron ese, listo para sumar, sacar y elegir premios.
 * No sella nada. Si había otra lista a medio armar, queda a un toque con Recuperar la lista anterior. Devuelve `false` si en la pantalla
 * hay un sorteo sin terminar: no se lo pisa.
 */
export function repetirConLaMismaGente(names: readonly string[]): boolean {
  if (app.drawn && !quedanSinMostrar()) newDraw("otraLista");
  if (app.frozen || app.drawn) return false;
  const habiaOtra = ponerLaMismaGente(names);
  history.pushState(null, "", "#sortear");
  dispatchEvent(new HashChangeEvent("hashchange"));
  if (habiaOtra) abrirTuGente();
  return true;
}
