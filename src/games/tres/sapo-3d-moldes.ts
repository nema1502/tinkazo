import { BufferAttribute, BufferGeometry } from "three";
import { enReposo } from "../en-reposo";
import { sinAzarDeTres } from "./ids";

/**
 * Lo que el patio del sapo hace una sola vez por visita: las figuras esculpidas y las texturas pintadas. La vitrina y el show arman la misma
 * escena, y volver a esculpir la rana cada vez dejaba la página quieta un cuarto de segundo. Acá queda lo hecho, y `porPasos` lo reparte en
 * ratos cortos para que ninguno se note.
 */
const FORMAS = new Map<string, BufferGeometry>(), PINTADAS = new Map<string, CanvasRenderingContext2D>();

/**
 * La figura `clave`, que se esculpe la primera vez. Devuelve una copia que comparte los números y no la memoria de la placa: cada escena suelta la
 * suya sin tocar la de otra. Lo que después se corre o se mueve punto por punto (la pila, la boca de la rana) no va acá.
 */
export function forma(clave: string, hace: () => BufferGeometry): BufferGeometry {
  let hecha = FORMAS.get(clave);
  if (!hecha) FORMAS.set(clave, (hecha = hace()));
  const g = new BufferGeometry(), indice = hecha.getIndex();
  for (const [nombre, a] of Object.entries(hecha.attributes)) g.setAttribute(nombre, new BufferAttribute(a.array, a.itemSize, a.normalized));
  if (indice) g.setIndex(new BufferAttribute(indice.array, 1));
  return g;
}

/** El lienzo `clave`, que se pinta la primera vez. Nadie le pinta encima después. */
export function pintura(clave: string, hace: () => CanvasRenderingContext2D | null): CanvasRenderingContext2D | null {
  const ya = PINTADAS.get(clave), cx = ya ?? hace();
  if (cx && !ya) PINTADAS.set(clave, cx);
  return cx;
}

/** Cuántas figuras y lienzos ya están hechos. */
export const hechas = (): number => FORMAS.size + PINTADAS.size;

/** Lo que da un paso que no tiene nada que hacer hasta que otro termine (la placa, armando sus programas). */
export const ESPERA = "espera";
/** Cuánto trabaja de corrido antes de dejar respirar a la página, en milisegundos: menos que un cuadro. */
const UN_CUADRO = 12;

/** Deja que la página dibuje y atienda lo que tenga pendiente. Con la pestaña tapada no espera. */
export const respiro = (): Promise<void> => (document.hidden ? Promise.resolve() : new Promise((r) => setTimeout(r)));

/** Da los pasos dejando respirar a la página cada tanto, mientras diga `sigue`. Con la pestaña tapada no espera: nadie mira y cada espera dura un segundo. */
export async function porPasos(pasos: Iterator<unknown>, sigue: () => boolean = () => true): Promise<void> {
  let desde = performance.now();
  while (sigue()) {
    const { done, value } = sinAzarDeTres(() => pasos.next());
    if (done) return;
    if (document.hidden || (value !== ESPERA && performance.now() - desde < UN_CUADRO)) continue;
    await new Promise((r) => setTimeout(r, value === ESPERA ? 16 : 0));
    desde = performance.now();
  }
}

/** Da los pasos de a uno, cada vez que la página no tiene nada que hacer. */
export function enLosRatosLibres(pasos: Iterator<unknown>, sigue: () => boolean): void {
  const seguir = (): void => {
    try {
      if (sigue() && !sinAzarDeTres(() => pasos.next()).done) enReposo(seguir);
    } catch (err) {
      // Nada depende de esto: lo que falte lo hace el show al armarse.
      console.warn("[3d] el patio no se adelantó", err);
    }
  };
  enReposo(seguir);
}
