import "./caras-puestas.css";
import { clave, type Clave } from "../personajes/clave";
import { TODOS } from "../personajes/retrato";
import { alistarLaGente, quienEsQuien, type QuienEsQuien } from "../quien-es-quien";
import { alVerse } from "./al-verse";
import { ponerFigura, ponerPersona, prepararRetratos } from "./mundo/retratos";

/** Lo que baja aparte de `cara-de-persona.ts`: cada lugar con su personaje, primero la figura y después su retrato. */

/** Quién está vistiendo cada lugar de la página: si se vuelve a pintar, el de antes deja. */
const ahora = new WeakMap<Element, { dejar(): void }>();
/** De quién es lo que ya está dibujado en cada lugar. */
const puestas = new WeakMap<Element, Clave | null>();

/**
 * Con más personas que las que entran en la memoria van todas con su figura, también las que ya tenían su retrato: cada uno se moldea en 3D, y
 * recorriendo una lista de mil se haría uno por renglón para tirarlo enseguida. Cuentan las personas y no los lugares: la cinta de la espera
 * escribe a cada una más de una vez.
 */
export function ponerCaras(donde: Element, lineas: () => readonly string[]): void {
  prepararRetratos();
  ahora.get(donde)?.dejar();
  let gente: Promise<QuienEsQuien> | null = null, noMirar = (): void => undefined;
  const este = { dejar: () => noMirar() }, sigue = (): boolean => ahora.get(donde) === este;
  ahora.set(donde, este);
  const lugares = donde.querySelectorAll<HTMLElement>(".cara-persona[data-cara]"), conRetrato = new Set([...lugares].map((l) => l.dataset.cara)).size <= TODOS;
  const poner = async (caja: HTMLElement): Promise<void> => {
    // Se mide acá, con la página recién acomodada: medir después de dibujar a otro la hace acomodar entera otra vez, por cada uno.
    const lado = caja.clientWidth || 48;
    const l = lineas();
    const quienes = await (gente ??= alistarLaGente(l, sigue).then(() => (sigue() ? quienEsQuien(l) : quienEsQuien([]))));
    if (!sigue()) return;
    const nombre = caja.dataset.cara ?? "", suya = quienes.esta(nombre) ? quienes.clave(nombre) : clave(nombre);
    if (puestas.has(caja) && puestas.get(caja) === suya) return;
    puestas.set(caja, suya);
    if (conRetrato) ponerPersona(caja, suya, { lado });
    else ponerFigura(caja, suya);
  };
  noMirar = alVerse(lugares, (c) => void poner(c));
}
