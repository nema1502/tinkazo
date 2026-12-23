/**
 * La llama del final de la portada pide su imagen un poco antes de verse: vive en la misma página que la herramienta, y quien no llega hasta
 * abajo no la baja. Mientras tanto se ve su silueta. El HTML lleva cuál es, y no una dirección.
 */
import "../ui/imagen-caida";

const poner = (imagen: Element): void => {
  const { llama = "", v = "" } = (imagen as SVGElement).dataset;
  if (llama) imagen.setAttribute("href", `/llama/${encodeURIComponent(llama)}.webp?v=${encodeURIComponent(v)}`);
};

const llamas = [...document.querySelectorAll("image[data-llama]")];
if (typeof IntersectionObserver === "function") {
  const mira = new IntersectionObserver((vistas) => {
    for (const v of vistas) if (v.isIntersecting) {
      poner(v.target);
      mira.unobserve(v.target);
    }
  }, { rootMargin: "600px" });
  for (const l of llamas) mira.observe(l);
} else llamas.forEach(poner);
