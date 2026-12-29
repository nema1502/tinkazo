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

/** Los premios y los iconos que esperan (`premiosAlAcercarse`, en `piezas.ts`): cada uno pide su imagen un poco antes de verse, y el escondido nunca. */
function traerPremiosAlAcercarse(): void {
  const traer = (caja: Element): void => {
    for (const img of caja.querySelectorAll("image[data-dibujo], image[data-icono]")) {
      // Lo que dice la página es solo cuál y de qué versión: la dirección es siempre de la carpeta de los premios o de la de los iconos.
      const marca = img.hasAttribute("data-icono") ? "data-icono" : "data-dibujo", [cual = "", version = ""] = (img.getAttribute(marca) ?? "").split(".webp?v=");
      img.setAttribute("href", `/${marca === "data-icono" ? "iconos" : "premios"}/${encodeURIComponent(cual)}.webp?v=${encodeURIComponent(version)}`);
      img.removeAttribute(marca);
    }
  };
  if (typeof IntersectionObserver !== "function") return traer(document.body);
  // En el papel sale todo, también lo que todavía no se había visto.
  addEventListener("beforeprint", () => {
    traer(document.body);
    for (const el of document.querySelectorAll(".s-espera")) el.classList.remove("s-espera");
  });
  const mira = new IntersectionObserver((vistos) => {
    for (const v of vistos) if (v.isIntersecting) {
      traer(v.target);
      mira.unobserve(v.target);
    }
  }, { rootMargin: "400px" });
  for (const caja of document.querySelectorAll(".s-premio, .s-lleva, .s-icono")) if (caja.querySelector("image[data-dibujo], image[data-icono]")) mira.observe(caja);
}

/** El aire de las filas de atrás, en Safari, espera a la imagen del público: `piezas.css` dice por qué. Es la misma que ya pide la hoja, y
 * Safari devuelve su dirección con cada barra y cada punto escapados: sin sacarlos pedía otra que no existe. */
function aireConLaImagen(): void {
  const cual = document.querySelector(".s-fila") && /url\(["']?([^"')]+)/.exec(getComputedStyle(document.documentElement).getPropertyValue("--grupo").replaceAll("\\", ""))?.[1];
  if (!cual) return;
  const img = new Image();
  img.onload = () => document.documentElement.setAttribute("data-con-gente", "");
  img.src = cual;
}

/** Miramos la escena, no cada papelito: nacen por encima del recorte y los rayos son mucho más grandes que la pantalla. */
function pauseLandingDecorations(): void {
  const landing = document.querySelector(".s-portada");
  if (!landing) return;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  landing.classList.toggle("s-poco-movimiento", (memory ?? 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2);

  const groups = [...document.querySelectorAll(".s-cab .wm-llama"), ...landing.querySelectorAll(
    ".s-gente, .s-tecla, .s-premio, .s-icono, .s-tele, .s-celu, .s-empresa .s-alza, .llg-svg",
  )];
  const visible = new Set<Element>();
  const update = (group: Element): void => {
    group.classList.toggle("s-en-pausa", document.hidden || !visible.has(group));
  };
  if (typeof IntersectionObserver === "function") {
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
        update(target);
      }
    });
    groups.forEach((group) => observer.observe(group));
  } else groups.forEach((group) => visible.add(group));
  groups.forEach(update);
  document.addEventListener("visibilitychange", () => groups.forEach(update));
}

pauseLandingDecorations();
aireConLaImagen();
cabeceraAlBajar();
fundirPremios(document);
traerPremiosAlAcercarse();
asomarAlBajar();
