/**
 * El juego con que se abre la herramienta cuando se llega desde una página de entrada: `/?juego=wheel#sortear`, desde la de la ruleta.
 * Es lo mismo que tocarlo en el selector, y se puede cambiar igual. Con una lista ya cerrada o un
 * juego que la persona ya eligió no se toca nada.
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
 * termina de armarse, con su lista ya repuesta: su código corre después que este y antes de `DOMContentLoaded`. Esperar a `load`, que
 * espera a las fotos, dejaba tiempo de elegir otro o de sellar, y ahí se lo cambiaba.
 */
export function iniciarJuegoPedido(): void {
  const juego = juegoPedido(location.search);
  if (juego === null) return;
  const resto = new URLSearchParams(location.search);
  resto.delete("juego");
  const quedan = resto.toString();
  history.replaceState(history.state, "", `${location.pathname}${quedan ? `?${quedan}` : ""}${location.hash}`);
  const poner = (): void => void Promise.all([import("../ui/freeze"), import("../state"), import("../ui/juego-del-borrador")]).then(
    ([herramienta, { app }, { juegoParaGuardar }]) => elegirElPedido(juego, herramienta, juegoParaGuardar()?.aMano === true || app.frozen !== null || app.drawn !== null),
    () => undefined,
  );
  if (document.readyState === "complete") poner();
  else document.addEventListener("DOMContentLoaded", poner, { once: true });
}
