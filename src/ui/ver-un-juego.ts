import { app, type Game } from "../state";

/**
 * Une la fila de los juegos que se ganan con quien verifica la cuenta, sin que ninguno de los dos importe al otro. `ya`: lo que verifica la cuenta, si
 * bajó. Sin nadie adentro no baja, y ahí nada está abierto. `traer` lo baja en el toque de Abrirla.
 */
export function losAbreLaCuenta(ya: () => LaCuenta | null, traer: () => Promise<LaCuenta>): { tiene: () => boolean; puede: () => boolean; abrir: () => Promise<void> } {
  return { tiene: () => ya()?.tieneLosDePremio() ?? false, puede: () => ya()?.sePuedenAbrirLosDePremio() ?? true, abrir: async () => (await traer()).abrirLosDePremio() };
}
interface LaCuenta {
  tieneLosDePremio: () => boolean;
  sePuedenAbrirLosDePremio: () => boolean;
  abrirLosDePremio: () => Promise<void>;
}

/** Se va a ver un juego: la ventana que dejó pasar a la de la cuenta (`mundo/ventana.ts`) no vuelve, o lo taparía. */
export const VA_A_VER = "tinkazo:va-a-ver";

/** Lo que presta la herramienta: elegir un juego a mano, y la ventana de los juegos con un resultado a la vista. */
export interface ComoSeVe {
  elegir: (g: Game) => void;
  verConOtro: () => void;
}

/**
 * Lleva a ver un juego que se acaba de abrir (#849), desde donde esté la persona. Armando el sorteo queda elegido y se ve en su lugar. Con un
 * resultado a la vista no se toca nada de ese sorteo: se abre la ventana de los juegos, donde ya está para verlo de nuevo con él.
 */
export function verUnJuego(g: Game, { elegir, verConOtro }: ComoSeVe): void {
  document.dispatchEvent(new Event(VA_A_VER));
  const ver = (): void => {
    if (app.drawn) return verConOtro();
    elegir(g);
    // La ventana de donde se vino ya no está: el teclado sigue en el nombre del juego, como con Probar otro juego.
    document.getElementById("mundo-juego")?.focus({ preventScroll: true });
  }, { vista, tab } = document.body.dataset;
  if (vista === "app" && tab === "nuevo") return ver();
  // `main.ts` cambia de vista al oír este mismo aviso, y se anotó antes: cuando corre `ver`, la herramienta ya está.
  addEventListener("hashchange", ver, { once: true });
  location.hash = "#sortear";
}
