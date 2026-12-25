import { enEnsayo } from "../../ensayo-modo";
import { app } from "../../state";
import { CLAVE_DE_LA_NOCHE } from "../noche-guardada";
import { sinCuentaElegido } from "../sin-cuenta";
import type { Despues } from "./despues";
import { enElStand } from "./piezas";
import type { Ventana } from "./ventana";

/**
 * Lo de después de sellar (`despues.ts`) no pesa al abrir la herramienta (#854): baja apenas el lugar está armado, mucho antes de que
 * alguien selle, y se suma a él sin que nada se mueva. Lo que ya nace con algo de eso a la vista (el ejemplo, el stand, quien sigue sin cuenta
 * y un sorteo que vuelve a su lugar al recargar) lo espera, igual que al stand. Y si no llegó y ya se selló, queda la mesa, que hace todo: nunca
 * una tecla que falta.
 */
type Parte = typeof import("./despues");

/** Hay una lista sellada. En el stand, Otra ronda ya se tocó y la que sigue está por arrancar: para la escena es una ronda en marcha. */
export const cerrada = (): boolean => app.frozen !== null || document.body.dataset.standArrancando === "1";
/** El resultado ya se vio. */
export const revelado = (): boolean => app.drawn !== null && document.getElementById("winner-box")?.style.display === "block";

let parte: Parte | null = null, pedida: Promise<void> | null = null, noVino = false;
/** Quién la espera con el lugar ya armado. */
let espera: (() => void) | null = null;

/** La pide, y si falla, una vez más. Termina siempre: si tampoco bajó, se prueba de nuevo cuando vuelve internet, salvo que ya se haya sellado. */
export const bajarLoDeDespues = (): Promise<void> =>
  (pedida ??= import("./despues").catch(() => import("./despues")).then(
    (m) => {
      parte = m;
      espera?.();
    },
    () => {
      noVino = true;
      pedida = null;
      addEventListener("online", () => cerrada() || void bajarLoDeDespues(), { once: true });
    },
  ));

function haySorteoGuardado(): boolean {
  try {
    return sessionStorage.getItem(CLAVE_DE_LA_NOCHE) !== null;
  } catch {
    return false;
  }
}
/** El lugar no se arma sin ella: algo de lo que pone se ve desde el principio. */
export const hayQueEsperarLoDeDespues = (): boolean =>
  !parte && !noVino && (cerrada() || enElStand() || enEnsayo() || document.body.dataset.demo === "1" || new URLSearchParams(location.search).has("demo") || sinCuentaElegido() || haySorteoGuardado());

/** Antes de armar el lugar por primera vez: termina enseguida si no hace falta, y también si no bajó. */
export const conLoQueSeVeYa = (): Promise<void> => (hayQueEsperarLoDeDespues() ? bajarLoDeDespues() : Promise.resolve());

/** Lo mismo que `montarDespues`, también si todavía no bajó: se monta en la pintada que sigue a su llegada, y ahí avisa con sus ventanas. */
export function montarDespues(op: Parameters<Parte["montarDespues"]>[0], alLlegar: (ventanas: readonly Ventana[]) => void): Despues {
  if (parte) return parte.montarDespues(op);
  let suyo: Despues | null = null;
  espera = op.pedir;
  void bajarLoDeDespues();
  return {
    ventanas: [],
    sellado: cerrada,
    revelado,
    pintar() {
      if (!suyo && parte) alLlegar((suyo = parte.montarDespues(op)).ventanas);
      if (suyo) return suyo.pintar();
      if (cerrada()) throw new Error("Lo de después de sellar no bajó");
    },
    soltar() {
      if (espera === op.pedir) espera = null;
      suyo?.soltar();
    },
  };
}
