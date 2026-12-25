import { guardarMoldes } from "../tres/gente/gente";
import { sinAzarDeTres } from "./carrera-3d-ids";
import { clavesDe, porPartes } from "./carrera-3d-jinetes";
import { hacerLlamas } from "./carrera-3d-llama";
import type { Vestuario } from "../tres/gente/a-medida";

/**
 * Lo que la carrera en 3D puede tener hecho antes de empezar. Moldear a la gente y a las llamas tardaba medio segundo de corrido, justo después de Sortear,
 * con la sala mirando. Se hace en los ratos libres de la espera, de a una pieza, con la lista entera por igual: todavía no se sabe quién gana ni quién corre
 * en cada grupo.
 *
 * No dibuja nada, no abre un contexto de WebGL y no hace falta para que el show arranque: si no llegó a terminar, la carrera hace lo que falta.
 */

/** Hasta cuántas personas se moldean de cerca: con más, el grupo se ve chico hasta el final, y sobra tiempo para hacerlo mientras corren. */
const DE_CERCA = 30;
/** Hasta cuántas se moldean en total. Las piezas se repiten de una persona a otra: con estas ya están casi todas. */
const COMO_MUCHO = 400;
/** Cuánto aguantan los moldes después de que se va una vista, en milisegundos. */
export const AGUANTAN = 60_000;

interface Rato { timeRemaining(): number }
type Global = { requestIdleCallback?: (f: (r: Rato) => void, o?: { timeout: number }) => number };
/** Cuando la página no está haciendo nada. Sin eso (Safari), cada tanto. */
const enUnRato = (f: (r?: Rato) => void): void => {
  const w = globalThis as Global;
  if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 400 });
  else setTimeout(f, 40);
};

/** Da los pasos en los ratos libres, todos los que entren en cada uno. */
const enRatos = (pasos: Generator<void>, sigue: () => boolean): Promise<void> => new Promise((listo, mal) => {
  const seguir = (rato?: Rato): void => {
    try {
      do if (!sigue() || sinAzarDeTres(() => pasos.next()).done) return listo();
      while ((rato?.timeRemaining() ?? 0) > 5);
      enUnRato(seguir);
    } catch (e) {
      mal(e as Error);
    }
  };
  enUnRato(seguir);
});

function* todo(nombres: readonly string[], vestuario?: Vestuario): Generator<void> {
  yield* hacerLlamas();
  const claves = clavesDe(nombres).slice(0, COMO_MUCHO);
  yield;
  // De lejos, a todos: con más de treinta la final la corre un grupo chico, que se arma así apenas empieza, y todavía no se sabe quiénes son.
  yield* porPartes(claves, "lejos", vestuario);
  yield* porPartes(claves, "muylejos", vestuario);
  if (claves.length <= DE_CERCA) yield* porPartes(claves, "cerca", vestuario);
}

let ahora: { de: string; soltar(): void } | null = null;

/** Empieza a moldear a esta gente en los ratos libres. Con la misma lista no hace nada, y con otra deja la de antes. */
export function adelantar(nombres: readonly string[], vestuario?: Vestuario): void {
  const de = `${vestuario ? "con otra ropa\n" : ""}${nombres.join("\n")}`;
  if (ahora?.de === de) return;
  const antes = ahora, soltar = guardarMoldes(), pasos = todo(nombres, vestuario);
  let sigue = true;
  ahora = {
    de,
    soltar() {
      sigue = false;
      soltar();
    },
  };
  // Recién ahora se sueltan los de antes: lo que se repite entre las dos listas se queda.
  antes?.soltar();
  // Si algo falla, no pasa nada: el show lo hace cuando arranca.
  enRatos(pasos, () => sigue).catch(() => undefined);
}

/** Lo mismo para la largada de la portada: las figuras que se ven, y sin apuro. Mientras tanto queda la imagen. Los moldes aguantan hasta que se arma. */
export function prepararLargada(nombres: readonly string[], vestuario?: Vestuario): Promise<void> {
  const claves = clavesDe(nombres);
  aguantarMoldes();
  return enRatos((function* () {
    yield* hacerLlamas();
    yield* porPartes(claves, "lejos", vestuario);
  })(), () => true);
}

/** Lo adelantado ya se usó, o se eligió otro juego. */
export function soltarLoAdelantado(): void {
  ahora?.soltar();
  ahora = null;
}

/** Guarda por un rato los moldes que hay. */
export function aguantarMoldes(): void {
  setTimeout(guardarMoldes(), AGUANTAN);
}
