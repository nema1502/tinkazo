/**
 * Los momentos del show (#773), en un solo lugar: quien quiera acompañarlos (el celular de quien mira, el video) escucha
 * `tinkazo:show` y no mira la página por dentro.
 *
 * `entra`: sale el título del juego. `corre`: el juego arrancó. `golpe`: alguien ganó y recién ahí van sus nombres, nunca antes.
 * `gano`: el resultado quedó a la vista con lo que sigue. `sigue`: se tocó el premio siguiente. `ganaron`: están todos juntos.
 * `fuera`: se volvió a la página.
 */
export type MomentoDelShow = "entra" | "corre" | "golpe" | "gano" | "sigue" | "ganaron" | "fuera";

export interface AvisoDelShow {
  readonly momento: MomentoDelShow;
  /** Quiénes, desde el golpe. */
  readonly nombres?: readonly string[];
  /** El lugar que se acaba de ver, contando desde uno, si los premios van de a uno. */
  readonly lugar?: number;
}

let ultimo: MomentoDelShow = "fuera";
export const momentoDelShow = (): MomentoDelShow => ultimo;

export function avisarMomento(momento: MomentoDelShow, mas: Omit<AvisoDelShow, "momento"> = {}): void {
  ultimo = momento;
  document.body.dataset.showMomento = momento;
  document.dispatchEvent(new CustomEvent<AvisoDelShow>("tinkazo:show", { detail: { momento, ...mas } }));
}
