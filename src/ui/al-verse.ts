/** Cuánto antes de verse. */
const ANTES = "240px";

/** Llama a `hacer` con cada lugar cuando está por verse, una vez. Lo que está escondido espera. Devuelve cómo dejar de mirar. */
export function alVerse(lugares: Iterable<HTMLElement>, hacer: (lugar: HTMLElement) => void): () => void {
  if (typeof IntersectionObserver !== "function") {
    for (const l of lugares) hacer(l);
    return () => undefined;
  }
  const ojo = new IntersectionObserver((vistas) => {
    for (const v of vistas) {
      if (!v.isIntersecting) continue;
      ojo.unobserve(v.target);
      hacer(v.target as HTMLElement);
    }
  }, { rootMargin: ANTES });
  for (const l of lugares) ojo.observe(l);
  return () => ojo.disconnect();
}
