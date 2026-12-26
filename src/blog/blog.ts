import "./blog.css";
import { cargaOpcional } from "../carga-opcional";
import { idiomaPreferido, onLangChange, setLang, type Lang } from "../idioma";
import "../ui/imagen-caida";
import { fundirPremios } from "../premios-vivos/vivos";
import { irAPagina } from "../se-va";

fundirPremios(document);

/**
 * Lo único que corre en una página del blog, además de lo de toda página de lectura.
 *
 * Cada dibujo se mueve una sola vez cuando aparece en la pantalla, unos segundos, y queda quieto y completo. Si se vuelve a
 * él, se mueve otra vez. Sin este archivo, o con movimiento reducido, el dibujo está completo desde el principio. La primera
 * escena trae `viva` en el HTML, así arranca con el primer pintado y no salta cuando llega este archivo.
 */
const escenas = document.querySelectorAll<HTMLElement>("[data-escena]");
if (escenas.length && typeof IntersectionObserver !== "undefined" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  /** Lista para empezar, frenada en su primer cuadro: así nunca se la ve completa y después volver a empezar. */
  const preparar = (e: Element): void => {
    e.classList.remove("viva");
    void (e as HTMLElement).offsetWidth;
    e.classList.add("viva", "en-pausa");
  };
  const mirar = new IntersectionObserver(
    (vistas) => {
      for (const v of vistas) {
        if (v.intersectionRatio >= 0.33) v.target.classList.remove("en-pausa");
        else if (!v.isIntersecting && !v.target.classList.contains("en-pausa")) preparar(v.target);
      }
    },
    { threshold: [0, 0.33] },
  );
  escenas.forEach((e) => mirar.observe(e));
}

// El tema de la dirección sigue en la herramienta.
const tema = new URLSearchParams(location.search).get("theme");
if (tema) {
  document.querySelectorAll<HTMLAnchorElement>("a[data-a-la-herramienta]").forEach((a) => {
    const destino = new URL(a.href);
    destino.searchParams.set("theme", tema);
    a.search = destino.search;
  });
}

/* ------------------------------------------------ el idioma: el de la dirección, y el otro en su página */

// Las demás páginas de lectura arrancan en el idioma que prefiere quien las abre (src/pagina.ts, que corre justo antes que esto).
// Esta se queda en el de su dirección. Se dice acá y no en `idioma.ts`, que también lo baja la página del celular.
const suyo: Lang = document.documentElement.dataset.idioma === "en" ? "en" : "es";
setLang(suyo);
const elOtro: Lang = suyo === "en" ? "es" : "en";
/** Esta misma página en el otro idioma. Conserva los parámetros, salvo `lang`: el idioma lo dice la dirección. */
const par = new URL(document.querySelector<HTMLLinkElement>(`link[hreflang="${elOtro}"]`)?.href ?? location.href);
const consulta = new URLSearchParams(location.search);
consulta.delete("lang");
par.search = consulta.toString();
// La lista de idiomas de la cabecera (src/ui/idiomas.ts) lo pone como enlace en vez de cambiar la página en el lugar.
document.documentElement.dataset.par = par.pathname + par.search;

if ((idiomaPreferido() === "en" ? "en" : "es") === elOtro) {
  // Quien llega a una guía en el otro idioma la lee igual: la página no cambia sola, y arriba le dice, en el suyo, dónde está.
  const aviso = document.createElement("div");
  aviso.className = "bl-otro";
  aviso.lang = elOtro;
  // Un buscador no lo cita como si fuera parte de la guía.
  aviso.setAttribute("data-nosnippet", "");
  const boton = document.createElement("a");
  boton.className = "bl-boton";
  boton.href = "/";
  boton.pathname = par.pathname;
  boton.search = par.search;
  boton.hreflang = elOtro;
  boton.textContent = elOtro === "en" ? "Read this in English" : "Leer en español";
  aviso.append(boton);
  document.querySelector("main > section")?.before(aviso);

  // Lo que sigue va en el idioma en que se leyó, y no en el del navegador. La dirección se completa recién al tocarla: a la vista
  // y para los buscadores queda la de siempre.
  const enElMismoIdioma = (e: Event): void => {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!a || a.hreflang || a.origin !== location.origin || a.pathname === location.pathname) return;
    const destino = new URL(a.href);
    destino.searchParams.set("lang", suyo);
    a.search = destino.search;
  };
  document.addEventListener("click", enElMismoIdioma, true);
  document.addEventListener("auxclick", enElMismoIdioma, true);
}

onLangChange((l) => {
  // El aviso ya no hace falta si la persona eligió este idioma. Si la lista de idiomas no bajó, el botón pide el otro de una: a su página.
  if (l === elOtro) irAPagina(par.pathname + location.search + location.hash);
  else document.querySelector(".bl-otro")?.remove();
});

/* ------------------------------------------------ las piezas, que solo están en algunas guías: las demás no bajan su código */

// Sin este código los textos se leen y se copian a mano, y la tecla de los papelitos baja la hoja en blanco.
if (document.querySelector("[data-copiar]")) void cargaOpcional(import("./copiar"));
const papelitos = document.querySelector<HTMLElement>("[data-papelitos]");
if (papelitos) void cargaOpcional(import("./papelitos").then((m) => m.montar(papelitos, suyo)));
for (const boton of document.querySelectorAll<HTMLButtonElement>("button[data-imprimir]")) boton.addEventListener("click", () => window.print());
