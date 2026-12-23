import "./caras-puestas.css";
import { clave, type Clave } from "../personajes/clave";
import { alistarLaGente, quienEsQuien, type QuienEsQuien } from "../quien-es-quien";
import { ponerPersona, prepararRetratos } from "./mundo/retratos";

/** Lo que baja aparte de `cara-de-persona.ts`: cada lugar con su personaje, primero la figura y después su retrato. */

/** Cuánto antes de verse se dibuja. */
const ANTES = "240px";
/** Quién está vistiendo cada lugar de la página: si se vuelve a pintar, el de antes deja. */
const ahora = new WeakMap<Element, { dejar(): void }>();
/** De quién es lo que ya está dibujado en cada lugar. */
const puestas = new WeakMap<Element, Clave | null>();

export function ponerCaras(donde: Element, lineas: () => readonly string[]): void {
  prepararRetratos();
  ahora.get(donde)?.dejar();
  let gente: Promise<QuienEsQuien> | null = null, ojo: IntersectionObserver | null = null;
  const este = { dejar: () => ojo?.disconnect() }, sigue = (): boolean => ahora.get(donde) === este;
  ahora.set(donde, este);
  const poner = async (caja: HTMLElement): Promise<void> => {
    // Se mide acá, con la página recién acomodada: medir después de dibujar a otro la hace acomodar entera otra vez, por cada uno.
    const lado = caja.clientWidth || 48;
    const l = lineas();
    const quienes = await (gente ??= alistarLaGente(l, sigue).then(() => (sigue() ? quienEsQuien(l) : quienEsQuien([]))));
    if (!sigue()) return;
    const nombre = caja.dataset.cara ?? "", suya = quienes.esta(nombre) ? quienes.clave(nombre) : clave(nombre);
    if (puestas.has(caja) && puestas.get(caja) === suya) return;
    puestas.set(caja, suya);
    ponerPersona(caja, suya, { lado });
  };
  const cajas = donde.querySelectorAll<HTMLElement>(".cara-persona[data-cara]");
  if (typeof IntersectionObserver !== "function") return cajas.forEach((c) => void poner(c));
  ojo = new IntersectionObserver((vistas) => {
    for (const v of vistas) {
      if (!v.isIntersecting) continue;
      ojo?.unobserve(v.target);
      void poner(v.target as HTMLElement);
    }
  }, { rootMargin: ANTES });
  for (const c of cajas) ojo.observe(c);
}
