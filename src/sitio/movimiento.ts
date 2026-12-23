/**
 * Lo que se mueve en el sitio nuevo. Nada nace escondido: la página se lee entera sin este código. Lo que entra al bajar se esconde
 * recién acá, y solo lo que todavía está debajo de lo que se ve.
 */
import { fundirPremios } from "../premios-vivos/vivos";

const quieto = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** La cabecera toma fondo cuando la página baja, para que se lea encima de todo. */
function cabeceraAlBajar(): void {
  const cabecera = document.querySelector(".s-cab");
  const mirar = (): void => void cabecera?.classList.toggle("baja", scrollY > 24);
  addEventListener("scroll", mirar, { passive: true });
  mirar();
}

function asomarAlBajar(): void {
  if (quieto() || typeof IntersectionObserver !== "function") return;
  const alto = innerHeight, abajo = [...document.querySelectorAll<HTMLElement>(".s-asoma")].filter((el) => el.getBoundingClientRect().top > alto);
  const mira = new IntersectionObserver((vistos) => {
    for (const v of vistos) if (v.isIntersecting) {
      v.target.classList.remove("s-espera");
      mira.unobserve(v.target);
    }
  }, { rootMargin: "0px 0px -8% 0px" });
  for (const el of abajo) {
    el.classList.add("s-espera");
    mira.observe(el);
  }
}

cabeceraAlBajar();
fundirPremios(document);
asomarAlBajar();
