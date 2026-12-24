import { clave, type Clave } from "../../personajes/clave";
import { alistarDeAUna, clavesDeLasLineas, versionDeLaGente } from "../../quien-es-quien";
import { enReposo } from "../en-reposo";

/** Qué lista es, con los personajes de ahora: si alguien cambió el suyo, es otra. */
const cual = (nombres: readonly string[]): string => `${versionDeLaGente()} ${JSON.stringify(nombres)}`;
/** La última lista: la misma se pide al cerrarla, para ir armando a la gente, y otra vez al empezar el juego. */
let ultima: { readonly de: string; readonly claves: readonly Clave[] } | null = null;
/** La lista que se está preparando. Otra, o el juego que empieza, la deja sin efecto. */
let pedida: object | null = null;
/** Lo que ya se vistió de esa lista, y de cuál es: si el juego empieza antes de terminar, sigue desde ahí. */
let enCurso: { readonly de: string; readonly van: ReturnType<typeof alistarDeAUna> } | null = null;
/** Cuánto se trabaja seguido al prepararla, en milisegundos: menos que un cuadro. */
const SEGUIDO = 8;

/** La persona de cada flor, la misma que en todos los juegos (`quien-es-quien.ts`). Un nombre en blanco también tiene la suya. */
export function personas(nombres: readonly string[]): readonly Clave[] {
  pedida = null;
  const de = cual(nombres), van = enCurso?.de === de ? enCurso.van : null;
  enCurso = null;
  if (ultima?.de === de) return ultima.claves;
  // Lo que faltaba de esa lista se termina ahora, y `clavesDeLasLineas` ya la encuentra hecha.
  while (van && !van.next().done);
  ultima = { de, claves: clavesDeLasLineas(nombres).map((c, i) => c ?? (clave(`persona ${i + 1}`) as Clave)) };
  return ultima.claves;
}

/** Las mismas, de a poco y con la página quieta: con una lista larga, todas juntas la frenaban. Después `personas` ya las tiene. */
export function prepararPersonas(nombres: readonly string[], listo: (claves: readonly Clave[]) => void): void {
  const esta = (pedida = {}), de = cual(nombres), van = enCurso?.de === de ? enCurso.van : alistarDeAUna(nombres);
  enCurso = { de, van };
  const seguir = (): void => {
    if (pedida !== esta) return;
    const desde = performance.now();
    let paso = van.next();
    while (!paso.done && performance.now() - desde < SEGUIDO) paso = van.next();
    if (paso.done) listo(personas(nombres));
    else enReposo(seguir);
  };
  enReposo(seguir);
}
