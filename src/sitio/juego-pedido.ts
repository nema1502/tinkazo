/**
 * El juego con que se abre la herramienta cuando se llega desde una página de entrada: `/?juego=wheel#sortear`, desde la de la ruleta.
 * Es lo mismo que tocarlo en el selector, y se puede cambiar igual. Con una lista ya cerrada no se toca nada.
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

/** Lo elige si está en el selector y a la vista. Dice si lo hizo. */
export function elegirElPedido(juego: string, { GAME_BUTTONS, elegirJuegoSinMas }: Herramienta, cerrada: boolean, doc: Document = document): boolean {
  const boton = GAME_BUTTONS.find(([, g]) => g === juego);
  if (cerrada || !boton || !doc.getElementById(boton[0]) || doc.getElementById(boton[0])?.hidden) return false;
  elegirJuegoSinMas(boton[1] as never);
  return true;
}

/** Espera a que la herramienta termine de armarse: su código corre después que este. */
export function iniciarJuegoPedido(): void {
  const juego = juegoPedido(location.search);
  if (juego === null) return;
  const poner = (): void => void Promise.all([import("../ui/freeze"), import("../state")]).then(([herramienta, { app }]) => elegirElPedido(juego, herramienta, app.frozen !== null || app.drawn !== null), () => undefined);
  if (document.readyState === "complete") poner();
  else addEventListener("load", poner, { once: true });
}
