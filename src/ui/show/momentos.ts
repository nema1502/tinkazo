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
  /** Un resultado que ya se había visto y se vuelve a abrir (Ver a todos, la página que se recargó): no acaba de ganar nadie. */
  readonly deNuevo?: boolean;
}

let ultimo: AvisoDelShow = { momento: "fuera" };
export const momentoDelShow = (): MomentoDelShow => ultimo.momento;
export const ultimoAvisoDelShow = (): AvisoDelShow => ultimo;
/** Se tocó el premio siguiente y todavía no se sabe si su juego sale (`avisarQueSigue`). */
let sinSaber: ReturnType<typeof setTimeout> | undefined;

export function avisarMomento(momento: MomentoDelShow, mas: Omit<AvisoDelShow, "momento" | "deNuevo"> = {}): void {
  clearTimeout(sinSaber);
  ultimo = { ...mas, momento, ...(seVuelveAVer ? { deNuevo: true } : {}) };
  document.body.dataset.showMomento = momento;
  document.dispatchEvent(new CustomEvent<AvisoDelShow>("tinkazo:show", { detail: ultimo }));
}

let seVuelveAVer = false;
/** Abre un resultado que ya se había visto: lo que se avise adentro lleva `deNuevo`. */
export function volverAVer<T>(abrir: () => T): T {
  seVuelveAVer = true;
  try {
    return abrir();
  } finally {
    seVuelveAVer = false;
  }
}

/**
 * Se tocó el premio siguiente. Si en ese toque no arranca ningún juego, lo que sigue a la vista es el resultado, y se dice: nadie queda
 * esperando un juego que no viene. Un toque de más, con el juego ya saliendo, no avisa nada.
 */
export function avisarQueSigue(): void {
  const { deNuevo: _, ...era } = ultimo;
  if (era.momento !== "gano" && era.momento !== "ganaron") return;
  avisarMomento("sigue");
  sinSaber = setTimeout(() => volverAVer(() => avisarMomento(era.momento, era)));
}
/** Arrancó un juego. */
export const elJuegoArranco = (): void => clearTimeout(sinSaber);
