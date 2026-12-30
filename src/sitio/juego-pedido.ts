/**
 * El juego con que se abre la herramienta cuando se llega desde una página de entrada: `/?juego=wheel#sortear`, desde la de la ruleta.
 * Es lo mismo que tocarlo en el selector, y se puede cambiar igual. Con una lista ya cerrada o un
 * juego que la persona ya eligió no se toca nada. El enlace que pide el stand con un juego (`/?stand&juego=race`) sí lo pone: adentro del
 * stand las rondas son de ejemplo, y el juego del sorteo que se estaba armando ya quedó guardado y vuelve al salir.
 */
interface Herramienta {
  readonly GAME_BUTTONS: ReadonlyArray<readonly [id: string, juego: string]>;
  readonly elegirJuegoSinMas: (juego: never) => void;
}

/** El juego que pide la dirección, o `null`. Con una demostración manda ella. */
export function juegoPedido(search: string): string | null {
  const p = new URLSearchParams(search), juego = p.get("juego");
  return juego && !p.has("demo") && !p.has("pose") ? juego : null;
}

/** Lo elige si está en el selector y a la vista, y si no hay nada decidido: una lista cerrada o un juego elegido a mano. Dice si lo hizo. */
export function elegirElPedido(juego: string, { GAME_BUTTONS, elegirJuegoSinMas }: Herramienta, decidido: boolean, doc: Document = document): boolean {
  const boton = GAME_BUTTONS.find(([, g]) => g === juego);
  if (decidido || !boton || !doc.getElementById(boton[0]) || doc.getElementById(boton[0])?.hidden) return false;
  elegirJuegoSinMas(boton[1] as never);
  return true;
}

/**
 * El pedido vale una vez: sale de la dirección al leerlo, así recargar no vuelve a cambiar el juego. Se elige apenas la herramienta
 * termina de armarse, con su lista ya repuesta. Con carga diferida ese momento puede llegar después de `DOMContentLoaded`. Si la
 * herramienta no llega, el pedido vuelve a la dirección, así Recargar abre con ese juego.
 */
export function iniciarJuegoPedido(armada?: Promise<unknown>): void {
  const juego = juegoPedido(location.search);
  if (juego === null) return;
  const pideStand = new URLSearchParams(location.search).has("stand");
  const dejar = (cambiar: (p: URLSearchParams) => void): void => {
    const p = new URLSearchParams(location.search);
    cambiar(p);
    const quedan = p.toString();
    history.replaceState(history.state, "", `${location.pathname}${quedan ? `?${quedan}` : ""}${location.hash}`);
  };
  dejar((p) => p.delete("juego"));
  const poner = (): void => void Promise.all([import("../ui/freeze"), import("../state"), import("../ui/juego-del-borrador"), import("../ensayo-modo")]).then(
    ([herramienta, { app }, { juegoParaGuardar }, { enStand }]) => elegirElPedido(juego, herramienta, (juegoParaGuardar()?.aMano === true && !(pideStand && enStand())) || app.frozen !== null || app.drawn !== null),
    () => undefined,
  );
  if (armada) void armada.then(poner, () => dejar((p) => p.set("juego", juego)));
  else if (document.readyState === "complete") poner();
  else document.addEventListener("DOMContentLoaded", poner, { once: true });
}
