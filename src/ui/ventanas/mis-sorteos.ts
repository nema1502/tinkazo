import { paraMostrar } from "../../equipos/etiquetas";
import { getLang } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { nombreDePersona } from "../../participaciones";
import { clave, type Clave } from "../../personajes/clave";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { quienEsQuien } from "../../quien-es-quien";
import { alguien, ponerMunecos } from "./dibujos";
import type { CaraDeMisSorteos } from "./enganche";

/** Hasta cuántas personas entran en el dibujo de una tarjeta. Las demás se leen en su renglón. */
const ENTRAN = 3;

/** Lo que pide terminar algo: guardar el sorteo que ya se vio, o seguir el que quedó sin sortear. */
const FALTA = "[data-grabar], [data-retomar], [data-traer-lista]";

/** El personaje de cada una de estas líneas, el mismo que tuvo en el juego: sale de su lista entera, como se la lee en la pantalla. */
function enSuLista(lista: readonly string[], lineas: readonly string[]): (Clave | null)[] {
  const dicen = paraMostrar(lista), gente = quienEsQuien(dicen);
  return lineas.map((l) => {
    const n = dicen[lista.indexOf(l)] ?? l;
    return gente.esta(n) ? gente.clave(n) : clave(gente.persona(n));
  });
}

/** Las figuras de cada tarjeta que ya se vio: al volver a pintar no se buscan otra vez. */
const sabidas = new Map<string, readonly (Clave | null)[]>();
/** Cómo se dibuja a quien falta. Cada tarjeta recién pintada lleva su número. */
let faltan: (() => string)[] = [];
let ojo: IntersectionObserver | undefined;

/** Mis sorteos con la cara nueva (#773): cada tarjeta con quien ganó, en dorado y con su premio en alto, y lo que falta terminar, primero. */
export const CARA_DE_MIS_SORTEOS: CaraDeMisSorteos = {
  dibujar({ premio, ganaron, lista, huella }) {
    const cosa = premioSvg(cualPremio(premio, getLang()));
    // Quien ganó con varias participaciones va una vez.
    const de = (n: string): string => (modesVisible() ? nombreDePersona(n) : n), quienes = ganaron.map(de);
    const van = ganaron.filter((_, i) => quienes.indexOf(quienes[i] as string) === i).slice(0, ENTRAN);
    const con = (claves: readonly (Clave | null)[]): string => claves.map((c) => alguien(c, { cosa, oro: true })).join("");
    const llave = [getLang(), huella, ...van].join("\n"), ya = lista.length ? sabidas.get(llave) : van.map((n) => clave(de(n)));
    let dibujo = van.length ? "" : cosa, falta = "";
    if (van.length && ya) dibujo = con(ya);
    else if (van.length) {
      falta = ` data-falta="${faltan.length}"`;
      faltan.push(() => {
        const claves = enSuLista(lista, van);
        sabidas.set(llave, claves);
        return con(claves);
      });
    }
    return `<div class="vn-escena" data-vn="${van.length ? "gano" : "premio"}" data-cuantos="${van.length}"${falta} aria-hidden="true">${dibujo}</div>`;
  },
  ordenar(lista) {
    ponerMunecos(lista);
    // Quien ganó se busca en su lista entera, y puede haber cientos de tarjetas: se hace la que se está por ver.
    const estos = faltan, poner = (e: HTMLElement): void => {
      e.innerHTML = estos[Number(e.dataset.falta)]?.() ?? "";
      delete e.dataset.falta;
      ponerMunecos(e);
    };
    faltan = [];
    ojo?.disconnect();
    ojo = typeof IntersectionObserver === "function" ? new IntersectionObserver((van, este) => {
      for (const { isIntersecting, target } of van) if (isIntersecting) {
        este.unobserve(target);
        // De a una: entre tarjeta y tarjeta la página sigue contestando.
        setTimeout(() => poner(target as HTMLElement));
      }
    }, { rootMargin: "400px" }) : undefined;
    for (const e of lista.querySelectorAll<HTMLElement>("[data-falta]")) {
      if (ojo) ojo.observe(e);
      else poner(e);
    }
    const sinTerminar = [...lista.querySelectorAll<HTMLElement>(".hist-card")].filter((c) => c.querySelector(FALTA));
    for (const c of sinTerminar) c.classList.add("vn-falta");
    // Con su grupo entero, si está en uno: una cabecera sin sus sorteos no dice nada.
    lista.prepend(...new Set(sinTerminar.map((c) => c.closest(".hist-grupo") ?? c)));
  },
};
