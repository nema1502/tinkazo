/**
 * Los dibujos de una guía que no están en la primera pantalla: cada uno pide su imagen un poco antes de verse, y quien no llega hasta
 * ahí no la baja. Mientras tanto se ve su silueta, en su mismo lugar. Solo con la cara nueva (`cara-nueva.ts`).
 */
const CARPETAS = ["gente", "llama", "cosas", "premios"];

/** La dirección se arma con una carpeta de las de arriba y el nombre que dice la página: nada más puede salir de acá. */
function poner(imagen: Element): void {
  const [, donde = "", cual = "", version = ""] = /^\/([a-z]+)\/([a-z0-9-]+)\.webp(?:\?v=([a-z0-9]+))?$/i.exec(imagen.getAttribute("data-llega") ?? "") ?? [];
  const carpeta = CARPETAS.find((c) => c === donde);
  imagen.removeAttribute("data-llega");
  if (carpeta && cual) imagen.setAttribute("href", `/${carpeta}/${encodeURIComponent(cual)}.webp${version ? `?v=${encodeURIComponent(version)}` : ""}`);
}
const traer = (caja: ParentNode): void => caja.querySelectorAll("image[data-llega]").forEach(poner);

if (typeof IntersectionObserver === "function") {
  const mira = new IntersectionObserver((vistas) => {
    for (const v of vistas) if (v.isIntersecting) {
      traer(v.target);
      mira.unobserve(v.target);
    }
  }, { rootMargin: "500px" });
  // Cada dibujo que espera, esté donde esté: una lista de lugares dejaría afuera al que se ponga en uno nuevo.
  document.querySelectorAll("svg[data-espera]").forEach((dibujo) => mira.observe(dibujo));
  // En el papel sale todo, también lo que todavía no se había visto.
  addEventListener("beforeprint", () => traer(document));
} else traer(document);

export {};
