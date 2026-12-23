import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLista, clavesPorPartes } from "../../personajes/lista";
import { enReposo } from "../en-reposo";

/** La última lista: la misma se pide al cerrarla, para ir armando a la gente, y otra vez al empezar el juego. */
let ultima: { de: string; claves: readonly Clave[] } | null = null;
/** La que se está preparando. Otra lista, o el juego que empieza, la deja sin efecto. */
let pedida: object | null = null;
/** Cuánto se trabaja seguido al prepararla, en milisegundos: menos que un cuadro. */
const SEGUIDO = 8;

/** La persona de cada flor. Un nombre en blanco también tiene la suya. */
export function personas(nombres: readonly string[]): readonly Clave[] {
  pedida = null;
  const de = JSON.stringify(nombres);
  if (ultima?.de !== de) ultima = { de, claves: conTodos(clavesDeLista(nombres)) };
  return ultima.claves;
}

/** Las mismas, de a poco y con la página quieta: con una lista larga, todas juntas la frenaban. Después `personas` ya las tiene. */
export function prepararPersonas(nombres: readonly string[], listo: (claves: readonly Clave[]) => void): void {
  const esta = (pedida = {}), de = JSON.stringify(nombres), van = clavesPorPartes(nombres);
  const seguir = (): void => {
    if (pedida !== esta) return;
    if (ultima?.de !== de) {
      const desde = performance.now();
      let paso = van.next();
      while (!paso.done && performance.now() - desde < SEGUIDO) paso = van.next();
      if (!paso.done) {
        enReposo(seguir);
        return;
      }
      ultima = { de, claves: conTodos(paso.value) };
    }
    pedida = null;
    listo(ultima.claves);
  };
  enReposo(seguir);
}

const conTodos = (claves: readonly (Clave | null)[]): readonly Clave[] => claves.map((c, i) => c ?? (clave(`persona ${i + 1}`) as Clave));
